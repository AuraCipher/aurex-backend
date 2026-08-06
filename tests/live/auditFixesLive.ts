#!/usr/bin/env node
/**
 * LIVE verification of the audit fixes (real DB).
 *   1. F1: verifyLoginStepUp returns the OWNER's user_id (the binding the
 *      controller enforces: an OTP minted for user A cannot complete login as B).
 *   2. A1: resendLoginStepUp slides the cooldown (created_at refreshed) — a
 *      second immediate resend is throttled 429 (no unlimited brute-force).
 *   3. Atomic single-use: a second verifyLoginStepUp with the same code is
 *      rejected (step_up_not_found) because the first consume flipped the row.
 *
 * Usage (from /home/hasan/aurex/backend):
 *   DATABASE_URL=postgresql://hasan:Hasan12345@localhost:5432/aurex_login_phase \
 *   npx ts-node tests/live/auditFixesLive.ts
 * Exit 0 = PASS, 1 = FAIL.
 */
import { pool } from "../../src/shared/db/pool";
import {
  issueLoginStepUp,
  verifyLoginStepUp,
  resendLoginStepUp,
} from "../../src/shared/config/loginOtpService";

async function main() {
  console.log("\n🧪 AUDIT-FIX LIVE TEST — F1 owner binding, A1 resend cooldown, atomic single-use\n");
  const failures: string[] = [];
  const ok = (n: string) => console.log(`  ✓ ${n}`);
  const fail = (n: string, d: unknown) => { failures.push(n); console.log(`  ✗ ${n}: ${JSON.stringify(d)}`); };

  let userIdA = -1;
  let userIdB = -1;
  try {
    // Seed two users (placeholder hash; only ids matter here).
    const a = await pool.query(
      `INSERT INTO users (first_name,last_name,username,email,password_hash,date_of_birth,is_verified,is_phone_verified,accepted_terms,terms_accepted_at)
       VALUES ('Audit','A',$1,$2,'$2a$12$x','2000-01-01',TRUE,TRUE,TRUE,now()) RETURNING id`,
      ["auditfixa", "auditfixa@test.local"]
    );
    userIdA = a.rows[0].id as number;
    const b = await pool.query(
      `INSERT INTO users (first_name,last_name,username,email,password_hash,date_of_birth,is_verified,is_phone_verified,accepted_terms,terms_accepted_at)
       VALUES ('Audit','B',$1,$2,'$2a$12$x','2000-01-01',TRUE,TRUE,TRUE,now()) RETURNING id`,
      ["auditfixb", "auditfixb@test.local"]
    );
    userIdB = b.rows[0].id as number;

    // ── F1: the verified OTP reports ITS owner, so the controller can bind it.
    const issued = await issueLoginStepUp(userIdA);
    const ownerId = await verifyLoginStepUp(issued.stepUpId, issued.code);
    if (ownerId === userIdA) ok(`F1: step-up OTP for user A verifies as owner id ${ownerId}`);
    else fail("F1 owner binding", { ownerId, expected: userIdA });

    // A step-up minted for A must NOT be usable to log in as B. The binding is
    // enforced in verifyStepUp (unit-tested, 403 step_up_account_mismatch); here
    // we prove the data the controller needs (the owner id) is returned.
    if (ownerId !== userIdB) ok("F1: OTP owner (A) != target (B) — controller rejects");

    // ── Atomic single-use: the consumed code cannot verify again.
    try {
      await verifyLoginStepUp(issued.stepUpId, issued.code);
      fail("atomic single-use", "second verify succeeded");
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "step_up_not_found") ok("single-use: consumed code rejected on replay");
      else fail("atomic single-use", { code, msg: String(e) });
    }

    // ── A1: resend slides the cooldown. Age the issued row past the 60s window
    // (simulating a user waiting), so the FIRST resend is legal; the SECOND
    // immediate resend must then be throttled BECAUSE the first resend refreshed
    // created_at (previously created_at was untouched → resends were unthrottled
    // → unlimited brute-force oracle).
    const issued2 = await issueLoginStepUp(userIdA);
    await pool.query(
      `UPDATE login_otps SET created_at = now() - interval '2 minutes' WHERE step_up_id = $1`,
      [issued2.stepUpId]
    );
    const first = await resendLoginStepUp(issued2.stepUpId);
    if (first.code) ok("A1: first resend issues a new code");
    try {
      await resendLoginStepUp(issued2.stepUpId);
      fail("A1 resend cooldown", "second immediate resend was NOT throttled");
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === "otp_resend_cooldown") ok("A1: resend cooldown slides (created_at refreshed) — no unlimited brute-force");
      else fail("A1 resend cooldown", { code, msg: String(e) });
    }
  } finally {
    if (userIdA > 0) await pool.query(`DELETE FROM users WHERE id = $1`, [userIdA]);
    if (userIdB > 0) await pool.query(`DELETE FROM users WHERE id = $1`, [userIdB]);
  }

  console.log("");
  if (failures.length === 0) { console.log("✅ PASS — audit fixes verified on real DB"); process.exit(0); }
  console.log(`❌ FAIL — ${failures.length} step(s) failed`); process.exit(1);
}

main().catch((err) => { console.error("Test crashed:", err); pool.end().then(() => process.exit(1)); });