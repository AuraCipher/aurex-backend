import { Request, Response, NextFunction } from "express";
import { pool } from "../../../shared/db/pool";
import { auth } from "../../../shared/auth/betterAuth";
import { pairBetterAuthUser } from "../../../shared/auth/pairBetterAuthUser";
import createHttpError from "http-errors";
import bcrypt from "bcryptjs";

interface UserRow {
  id: number;
  username: string;
  email: string;
  password_hash: string;
  first_name: string;
  last_name: string;
  first_login_completed: boolean;
  voice_registered: boolean;
  voice_lock_enabled: boolean;
  is_admin: boolean;
  is_verified: boolean;
  better_auth_user_id: string | null;
}

function isLoginApiError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { statusCode?: number; status?: number; code?: string };
  const status = candidate.statusCode ?? candidate.status;
  if (status === 401) return true;
  const code = candidate.code ?? "";
  return ["INVALID_EMAIL_OR_PASSWORD", "UNAUTHORIZED", "INVALID_PASSWORD"].includes(code);
}

const loginUser = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { identifier, password } = req.body;

    const query = `SELECT id, email, password_hash, first_name, last_name,
                   first_login_completed, voice_registered, voice_lock_enabled, is_admin,
                   is_verified, better_auth_user_id
                   FROM users WHERE email = $1 OR username = $1`;

    const result = await pool.query<UserRow>(query, [identifier]);
    const user = result.rows[0];

    if (!user) {
      return next(createHttpError(401, "Invalid email, username, or password"));
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return next(createHttpError(401, "Invalid email, username, or password"));
    }

    // Blocked-until-verified: unverified accounts may not log in. They must
    // complete /verify-email first (code: email_not_verified).
    if (!user.is_verified) {
      return next(
        createHttpError(
          403,
          "Please verify your email before logging in",
          { code: "email_not_verified" }
        )
      );
    }

    // Lazy-pair legacy users the first time they log in (idempotent).
    if (!user.better_auth_user_id) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const name =
          user.first_name && user.last_name
            ? `${user.first_name} ${user.last_name}`
            : (user.username ?? user.email);
        await pairBetterAuthUser(client, {
          userId: user.id,
          email: user.email,
          passwordHash: user.password_hash,
          name,
        });
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    }

    // Authenticate via better-auth (uses our bcrypt verify hook).
    let data: { token?: string | null };
    try {
      data = await auth.api.signInEmail({
        body: { email: user.email, password },
      });
    } catch (error) {
      if (isLoginApiError(error)) {
        return next(createHttpError(401, "Invalid email, username, or password"));
      }
      throw error;
    }

    const token = data.token;
    if (!token) {
      return next(createHttpError(401, "Invalid email, username, or password"));
    }

    if (!user.first_login_completed) {
      await pool.query("UPDATE users SET first_login_completed = TRUE WHERE id = $1", [user.id]);
      user.first_login_completed = true;
    }

    res.status(200).json({
      success: true,
      token,
      user: {
        id: user.id,
        username: user.username,
        first_name: user.first_name,
        last_name: user.last_name,
        email: user.email,
        first_login_completed: user.first_login_completed,
        voice_registered: user.voice_registered,
        voice_lock_enabled: user.voice_lock_enabled,
        is_admin: user.is_admin,
      },
    });
  } catch (error) {
    next(error);
  }
};

export { loginUser };