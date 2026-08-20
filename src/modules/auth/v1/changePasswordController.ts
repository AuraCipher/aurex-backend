import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { fromNodeHeaders } from 'better-auth/node';
import { pool } from '../../../shared/db/pool';
import createHttpError from 'http-errors';
import { auth } from '../../../shared/auth/betterAuth';
import { logEvent } from '../../../shared/activity-log/service';

export const changePassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.userId;
    const { current_password, new_password, confirm_password } = req.body;

    if (!current_password || !new_password || !confirm_password) {
      return next(createHttpError(400, 'All fields are required'));
    }

    if (new_password !== confirm_password) {
      return next(createHttpError(400, 'New passwords do not match'));
    }

    if (new_password.length < 8) {
      return next(createHttpError(400, 'Password must be at least 8 characters'));
    }

    // Get current password hash
    const result = await pool.query('SELECT password_hash FROM users WHERE id = $1', [userId]);
    if (result.rowCount === 0) return next(createHttpError(404, 'User not found'));

    const currentHash = result.rows[0].password_hash as string;
    const isValid = await bcrypt.compare(current_password, currentHash);
    if (!isValid) {
      void logEvent({
        userId: req.userId ?? null,
        eventType: 'security.password_change_failed',
        category: 'security',
        outcome: 'failure',
        metadata: {},
      });
      return next(createHttpError(400, 'Current password is incorrect'));
    }

    const newHash = await bcrypt.hash(new_password, 12);

    // Keep BOTH stores in sync in a single transaction: the business users row
    // and the better-auth credential account.
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [newHash, userId]);
      await client.query(
        `UPDATE betteraccounts SET "password" = $1
            WHERE "providerId" = 'credential'
              AND "userId" = (SELECT better_auth_user_id FROM users WHERE id = $2)`,
        [newHash, userId]
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    // After the password (and all other credentials) have been rotated, revoke
    // every other live session. A failure here means the rotation committed but
    // the revoke did not complete — surface the 500 rather than reporting
    // success (the outer catch passes the error to next(err) and no response is
    // sent twice).
    await auth.api.revokeOtherSessions({ headers: fromNodeHeaders(req.headers) });

    void logEvent({
      userId: req.userId ?? null,
      eventType: 'security.password_changed',
      category: 'security',
      outcome: 'success',
      metadata: {},
    });

    res.json({ success: true, message: 'Password changed successfully' });
  } catch (error) {
    next(error);
  }
};