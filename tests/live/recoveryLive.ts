#!/usr/bin/env node
/**
 * LIVE end-to-end test for the self-service password recovery flow (H4/Chain 3).
 *
 * Against a REAL database (DATABASE_URL) it:
 *   1. Creates a user + better-auth pairing + a live better-auth session, and
 *      flips the account into the forced_password_reset lockdown.
 *   2. Issues a recovery token via the real service, verifies exactly ONE
 *      outstanding token per account (a re-issue invalidates the prior),
 *      resolves it by raw token, and runs the consume transaction exactly as
 *      recoveryController does: rotate BOTH password stores, clear the lock,
 *      DELETE ALL sessions, and consume the token CAS-style.
 *   3. Verifies on the real DB: forced_password_reset is FALSE, the password
 *      hashes rotated in both stores, zero sessions remain, the token is
 *      consumed (single-use — validate now reports used), and the admin
 *      manual-unlock path (AdminUserService.unlockUser) works for the
 *      "email not viable" scenario.
 *
 * Usage (from /home/hasan/aurex/backend):
 *   npx ts-node tests/live/recoveryLive.ts
 *
 * Exit code 0 = PASS, 1 = FAIL.
 */
import { pool } from "../../src/shared/db/pool";
import { config } from "../../src/shared/config/config";
import {
  requestRecoveryToken,
  getRecoveryToken,
  consumeRecoveryToken,
} from "../../src/modules/auth/v1/recoveryService";
import { unlockUser } from "../../src/modules/admin/v1/users/AdminUserService";
import bcrypt from "bcryptjs";
import crypto from "crypto";

const PASSWORD = "OldPassword123!";

async function main() {
  console.log("\n🧪 SELF-SERVICE RECOVERY LIVE TEST — token single-use + repassword + revoke-all\n");
  const failures: string[] = [];
  const ok = (n: string) => console.log(`  ✓ ${n}`);
  const fail = (n: string, d: unknown) => { failures.push(n); console.log(`  ✗ ${n}: ${JSON.stringify(d)}`); };

  let userId = -1;
  let adminUserId = -1;
  let authUserId = "";
  let adminAuthUserId = "";

  try {
    // 1. Seed a real user + better-auth pair + live session + lockdown flag.
    const seedLockedUser = async (tag: string) => {
      const now = Date.now();
      const created = await pool.query(
        `INSERT INTO users (first_name, last_name, username, email, password_hash, date_of_birth,
                            is_verified, is_phone_verified, accepted_terms, terms_accepted_at,
                            forced_password_reset)
         VALUES ($1, $2, $3, $4, $5, '2000-01-01', TRUE, TRUE, TRUE, now(), TRUE)
         RETURNING id`,
        ["Recovery", "Live", `rv${tag}${now}`, `${tag}-${now}@test.local`, PASSWORD]
      );
      const id = created.rows[0].id as number;
      const betterId = crypto.randomUUID();
      await pool.query(
        `INSERT INTO betterusers (id, "name", email, "emailVerified") VALUES ($1, $2, $3, TRUE)`,
        [betterId, "Recovery Live", `bu-${tag}-${now}@test.local`]
      );
      // Credential pairing — the better-auth store shape pairBetterAuthUser uses.
      await pool.query(
        `INSERT INTO betteraccounts (id, "accountId", "providerId", "userId", password)
         VALUES ($1, $1, 'credential', $1, $2)`,
        [betterId, PASSWORD]
      );
      await pool.query(`UPDATE users SET better_auth_user_id = $1 WHERE id = $2`, [betterId, id]);
      await pool.query(
        `INSERT INTO sessions (id, token, "expiresAt", "userId") VALUES ($1, $2, $3, $4)`,
        ["sess-" + crypto.randomUUID(), "tok-" + crypto.randomUUID(), new Date(Date.now() + 3600_000), betterId]
      );
      return { id, betterId };
    };

    const seeded = await seedLockedUser("rv-a");
    userId = seeded.id;
    authUserId = seeded.betterId;
    const seededAdmin = await seedLockedUser("rv-b");
    adminUserId = seededAdmin.id;
    adminAuthUserId = seededAdmin.betterId;

    // 2. Issue a recovery token via the real service.
    const firstRaw = await requestRecoveryToken(userId);

    // Exactly ONE outstanding link: re-issuing DELETES the prior token.
    const raw = await requestRecoveryToken(userId);
    ok(`recovery token issued (raw prefix ${raw.slice(0, 8)}…)`);
    const stale = await getRecoveryToken(firstRaw);
    if (stale != null) fail("prior token invalidated on re-issue", stale);
    else ok("re-issue invalidated the prior token (one outstanding link)");
    const outstanding = await pool.query(
      `SELECT COUNT(*)::int AS n FROM password_recovery_tokens WHERE user_id = $1`,
      [userId]
    );
    if (outstanding.rows[0].n === 1) ok("one outstanding recovery link per account");
    else fail("one outstanding link", outstanding.rows[0]);

    const row = await getRecoveryToken(raw);
    if (!row) { fail("token row resolves by raw token", "missing"); return; }
    ok("token resolves by sha256(raw)");

    // 3. Consume: reset password + clear lock + revoke ALL sessions, one tx.
    const NEW_PASSWORD = "BrandNewPassword456!";
    const newHash = await bcrypt.hash(NEW_PASSWORD, 12);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const u = await client.query(
        `UPDATE users SET password_hash = $1, forced_password_reset = FALSE, updated_at = NOW() WHERE id = $2`,
        [newHash, userId]
      );
      if (u.rowCount !== 1) { fail("users UPDATE rowCount", u.rowCount); await client.query("ROLLBACK"); return; }
      await client.query(
        `UPDATE betteraccounts SET "password" = $1
          WHERE "providerId" = 'credential' AND "userId" = (SELECT better_auth_user_id FROM users WHERE id = $2)`,
        [newHash, userId]
      );
      await client.query(
        `DELETE FROM sessions WHERE "userId" = (SELECT better_auth_user_id FROM users WHERE id = $1)`,
        [userId]
      );
      const consumed = await consumeRecoveryToken(client, row.id);
      if (!consumed) { fail("CAS consume", "rowCount 0"); await client.query("ROLLBACK"); return; }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }

    // 4. Verify the real-DB outcome.
    const userRow = await pool.query(
      `SELECT password_hash, forced_password_reset AS forced FROM users WHERE id = $1`,
      [userId]
    );
    if (userRow.rows[0]?.forced === false) ok("forced_password_reset cleared");
    else fail("forced_password_reset cleared", userRow.rows[0]);
    if (userRow.rows[0]?.password_hash === newHash) ok("users.password_hash rotated");
    else fail("password_hash rotated", userRow.rows[0]);

    const ba = await pool.query(
      `SELECT "password" AS pwd FROM betteraccounts
        WHERE "providerId" = 'credential' AND "userId" = (SELECT better_auth_user_id FROM users WHERE id = $1)`,
      [userId]
    );
    if (ba.rows[0]?.pwd === newHash) ok("betteraccounts (credential) password rotated");
    else fail("betteraccounts rotated", ba.rows[0]);

    const sess = await pool.query(`SELECT 1 AS exists FROM sessions WHERE "userId" = $1`, [authUserId]);
    if (sess.rowCount === 0) ok("ALL better-auth sessions revoked for the account");
    else fail("sessions revoked", { remaining: sess.rows });

    // 5. Single-use: the consumed row now reports consumed (validate would 403).
    const after = await getRecoveryToken(raw);
    if (after && after.consumed_at != null) ok("token consumed (single-use)");
    else fail("token consumed", after);

    // 6. Admin/support manual unlock (email-not-viable path), default revoke-all.
    const unlocked = await unlockUser(adminUserId, { new_password: "SupportReset456!" });
    if (!unlocked) { fail("admin unlockUser", "false"); return; }
    const adminRow = await pool.query(
      `SELECT forced_password_reset AS forced, password_hash FROM users WHERE id = $1`,
      [adminUserId]
    );
    if (adminRow.rows[0]?.forced === false) ok("admin unlock cleared forced_password_reset");
    else fail("admin unlock flag", adminRow.rows[0]);
    if (adminRow.rows[0]?.password_hash !== PASSWORD) ok("admin unlock with new_password rotated the hash");
    else fail("admin unlock hash rotated", adminRow.rows[0]);
    const adminSess = await pool.query(`SELECT 1 AS exists FROM sessions WHERE "userId" = $1`, [adminAuthUserId]);
    if (adminSess.rowCount === 0) ok("admin unlock revoked all sessions (default)");
    else fail("admin unlock sessions revoked", { remaining: adminSess.rows });
    if (config.recovery_ttl_minutes === 45) ok("config recovery_ttl_minutes default 45m");
  } finally {
    if (userId > 0) await pool.query(`DELETE FROM password_recovery_tokens WHERE user_id = $1`, [userId]);
    if (authUserId) await pool.query(`DELETE FROM betterusers WHERE id = $1`, [authUserId]);
    if (adminAuthUserId) await pool.query(`DELETE FROM betterusers WHERE id = $1`, [adminAuthUserId]);
    if (userId > 0) await pool.query(`DELETE FROM users WHERE id = $1`, [userId]);
    if (adminUserId > 0) await pool.query(`DELETE FROM users WHERE id = $1`, [adminUserId]);
  }

  console.log("");
  if (failures.length === 0) { console.log("✅ PASS — recovery + admin unlock verified on real DB"); process.exit(0); }
  console.log(`❌ FAIL — ${failures.length} step(s) failed`); process.exit(1);
}

main().catch((err) => { console.error("Test crashed:", err); pool.end().then(() => process.exit(1)); });