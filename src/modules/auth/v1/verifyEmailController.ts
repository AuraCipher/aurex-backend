import { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import { pool } from "../../../shared/db/pool";
import { verifyOtp, issueOtp } from "../../../shared/config/otpService";
import { sendOtp } from "../../../shared/config/emailService";

interface UserIdRow {
  id: number;
}

async function findByEmail(email: string): Promise<number | null> {
  const result = await pool.query<UserIdRow>(
    `SELECT id FROM users WHERE email = $1`,
    [email]
  );
  return result.rows[0]?.id ?? null;
}

/**
 * POST /verify-email — body { email, code }.
 * Verifies the pending OTP; on success the account becomes verified.
 *  200 { success:true, message: "Email verified successfully" }
 *  400 wrong/expired code, 429 attempt-limited (codes forwarded by error handler).
 */
export const verifyEmail = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { email, code } = req.body;
    if (!email || !code) {
      return next(
        createHttpError(400, "email and code are required", {
          code: "otp_missing_fields",
        })
      );
    }

    const userId = await findByEmail(email);
    if (userId === null) {
      return next(
        createHttpError(400, "No verification request found for that email", {
          code: "otp_not_found",
        })
      );
    }

    await verifyOtp(userId, email, code);

    res.status(200).json({
      success: true,
      message: "Email verified successfully",
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /verify-email/resend — body { email }.
 * Issues and delivers a fresh code, honoring the resend cooldown (429).
 */
export const resendOtp = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const { email } = req.body;
    if (!email) {
      return next(
        createHttpError(400, "email is required", { code: "otp_missing_fields" })
      );
    }

    const userId = await findByEmail(email);
    if (userId === null) {
      return next(
        createHttpError(400, "No account found for that email", {
          code: "otp_not_found",
        })
      );
    }

    const code = await issueOtp(userId, email);
    await sendOtp(email, code);

    res.status(200).json({
      success: true,
      message: "Verification code sent",
    });
  } catch (error) {
    next(error);
  }
};