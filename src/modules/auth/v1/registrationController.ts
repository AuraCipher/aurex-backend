import { Request, Response, NextFunction } from "express";
import { pool } from "../../../shared/db/pool";
import { auth } from "../../../shared/auth/betterAuth";
import bcrypt from "bcryptjs";
import createHttpError from "http-errors";
import { issueOtp } from "../../../shared/config/otpService";
import { sendOtp } from "../../../shared/config/emailService";

const createUser = async (req: Request, res: Response, next: NextFunction) => {
  let insertedUserId: number | null = null;
  try {
    //body already passed through validator + dbcheck middlewares
    const { first_name, last_name, username, email, password, date_of_birth, accepted_terms } = req.body;

    // Consent is required (belt-and-suspenders on top of the validator,
    // providing the machine-readable terms_not_accepted code).
    if (accepted_terms !== true && accepted_terms !== "true") {
      throw createHttpError(400, "You must accept the terms of service", {
        code: "terms_not_accepted",
      });
    }

    // Hash the password (single bcrypt cost-12 scheme shared with legacy users).
    const hashedPassword = await bcrypt.hash(password, 12);

    // Insert the business `users` row (system-of-record, int id).
    const result = await pool.query<{ id: number; username: string; email: string; created_at: Date }>(
      `
      INSERT INTO users(first_name, last_name, username, email, password_hash, date_of_birth, accepted_terms, terms_accepted_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)
      RETURNING id, username, email, created_at`,
      [first_name, last_name, username, email, hashedPassword, date_of_birth, true, new Date()]
    );
    const newUser = result.rows[0];
    if (!newUser) {
      throw new Error("Failed to create user row");
    }
    insertedUserId = newUser.id;

    // Create the matching better-auth user + credential account.
    const name = first_name && last_name ? `${first_name} ${last_name}` : (username ?? email);
    const signUp = await auth.api.signUpEmail({
      body: { name, email, password },
    });
    const betterUserId = signUp.user?.id;
    if (!betterUserId) {
      throw new Error("Failed to create better-auth user");
    }

    // Cross-map both ways: users.better_auth_user_id ↔ betterusers.business_user_id.
    await pool.query("UPDATE users SET better_auth_user_id = $1 WHERE id = $2", [betterUserId, newUser.id]);
    await pool.query("UPDATE betterusers SET business_user_id = $1 WHERE id = $2", [newUser.id, betterUserId]);

    // Issue an email-verification OTP and deliver it. The account stays
    // unverified until /verify-email succeeds; login is gated on is_verified.
    const code = await issueOtp(newUser.id, newUser.email);
    await sendOtp(newUser.email, code);

    res.status(201).json({
      success: true,
      message: "User created successfully",
      data: {
        id: newUser.id,
        username: newUser.username,
        email: newUser.email,
        createdAt: newUser.created_at,
        // ADDITIVE: new account starts blocked-until-verified.
        isVerified: false,
      },
    });
  } catch (error) {
    // Avoid an orphaned business user row if the better-auth pairing failed.
    if (insertedUserId !== null) {
      try {
        await pool.query("DELETE FROM users WHERE id = $1", [insertedUserId]);
      } catch (cleanupError) {
        // best-effort cleanup; surface the original error
        // TODO: log cleanup failure
      }
    }
    next(error);
  }
};

export { createUser };