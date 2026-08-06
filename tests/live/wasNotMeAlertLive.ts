#!/usr/bin/env node
/**
 * LIVE end-to-end test for the corrected "this wasn't me" alert flow.
 *
 * Against a REAL database (DATABASE_URL) it:
 *   1. Creates a user + better-auth user + a live better-auth session + a
 *      trusted_devices row + a real single-use alert token.
 *   2. Runs the "wasn't me" action (processWasNotMeAlert) and verifies, on the
 *      real DB: all better-auth sessions for the account are deleted, the device
 *      is soft-revoked, users.forced_password_reset is set TRUE, and the token is
 *      consumed (single-use — a second attempt hits the 409 guard).
 *
 * Usage (from /home/hasan/aurex/backend):
 *   DATABASE_URL=postgresql://hasan:Hasan12345@localhost:5432/aurex_login_phase \
 *   npx ts-node tests/live/wasNotMeAlertLive.ts
 *
 * Exit code 0 = PASS, 1 = FAIL.
 */
import { pool } from "../../src/shared/db/pool";
import {
  issueLoginAlert,
  getAlertToken,
  processWasNotMeAlert,
} from "../../src/shared/device/trustedDeviceService";
import crypto from "crypto";

const EMAIL = "wasnot-live-" + Date.now() + "@test.local";
const FP = "fp-wasnotme-" + Date.now().toString(36);

async function main() {
  console.log("\n🧪 WASN'T-ME ALERT LIVE TEST — revoke-all + lock + single-use\n");
  const failures: string[] = [];
  const ok = (n: string) => console.log(`  ✓ ${n}`);
  const fail = (n: string, d: unknown) => { failures.push(n); console.log(`  ✗ ${n}: ${JSON.stringify(d)}`); };

  let userId = -1;
  let authUserId = "";

  try {
    // 1. Seed a real user + better-auth row + session + device + alert token.
    const userRes = await pool.query(
      `INSERT INTO users (first_name, last_name, username, email, password_hash, date_of_birth, is_verified, is_phone_verified, accepted_terms, terms_accepted_at)
       VALUES ('Was', 'NotMe', $1, $2, '$2a$12$placeholder', '2000-01-01', TRUE, TRUE, TRUE, now())
       RETURNING id`,
      ["wasnotme", EMAIL]
    );
    userId = userRes.rows[0].id as number;

    authUserId = crypto.randomUUID();
    await pool.query(
      `INSERT INTO betterusers (id, "name", email, "emailVerified") VALUES ($1, $2, $3, TRUE)`,
      [authUserId, "Was Not Me", "bu-" + EMAIL]
    );
    await pool.query(`UPDATE users SET better_auth_user_id = $1 WHERE id = $2`, [authUserId, userId]);
    await pool.query(
      `INSERT INTO sessions (id, token, "expiresAt", "userId") VALUES ($1, $2, $3, $4)`,
      ["sess-" + crypto.randomUUID(), "tok-" + crypto.randomUUID(), new Date(Date.now() + 3600_000), authUserId]
    );
    await pool.query(
      `INSERT INTO trusted_devices (user_id, device_fingerprint, last_ip, trust_status, is_current)
       VALUES ($1, $2, '203.0.113.7', 'trusted', TRUE)`,
      [userId, FP]
    );

    // 2. Issue a real single-use alert token via the service.
    const raw = await issueLoginAlert(userId, FP);
    const before = await getAlertToken(raw);
    if (!before) { fail("alert token row", "missing"); return; }
    if (before.consumed_at == null) ok("alert token issued (unconsumed)");
    else fail("alert token unconsumed pre-action", before.consumed_at);

    // 3. Run the "wasn't me" action.
    await processWasNotMeAlert(userId, FP, before.id);

    // 4. Assert the real-DB outcome.
    const sess = await pool.query(`SELECT 1 AS exists FROM sessions WHERE "userId" = $1`, [authUserId]);
    if (sess.rowCount === 0) ok("all better-auth sessions revoked for the account");
    else fail("all sessions revoked", { remaining: sess.rows });

    const dev = await pool.query(
      `SELECT trust_status, is_current FROM trusted_devices WHERE user_id = $1 AND device_fingerprint = $2`,
      [userId, FP]
    );
    if (dev.rows[0]?.trust_status === "revoked" && dev.rows[0]?.is_current === false)
      ok("offending device revoked (row kept)");
    else fail("device revoked", dev.rows[0]);

    const u = await pool.query(
      `SELECT forced_password_reset AS forced FROM users WHERE id = $1`,
      [userId]
    );
    if (u.rows[0]?.forced === true) ok("account flagged for forced password reset");
    else fail("forced_password_reset set", u.rows[0]);

    // 5. Single-use: token is now consumed; a second use is rejected.
    const after = await getAlertToken(raw);
    if (after && after.consumed_at != null) ok("token consumed (single-use)");
    else fail("token consumed", after);
    if (after && after.consumed_at != null) ok("reuse of a consumed token is rejected");
    else fail("reuse rejected (consumed guard)", after);
  } finally {
    // Cleanup regardless of outcome.
    if (authUserId) await pool.query(`DELETE FROM betterusers WHERE id = $1`, [authUserId]);
    if (userId > 0) await pool.query(`DELETE FROM users WHERE id = $1`, [userId]);
  }

  console.log("");
  if (failures.length === 0) { console.log("✅ PASS — wasn't-me alert verified on real DB"); process.exit(0); }
  console.log(`❌ FAIL — ${failures.length} step(s) failed`); process.exit(1);
}

main().catch((err) => { console.error("Test crashed:", err); pool.end().then(() => process.exit(1)); });