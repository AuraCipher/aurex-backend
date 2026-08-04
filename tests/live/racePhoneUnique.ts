#!/usr/bin/env node
/**
 * Live race-condition test for phone_number partial unique index.
 *
 * Simulates two concurrent finalize attempts with the same phone number.
 * The race: two sessions (B and C) both complete steps 1-6 with the same phone,
 * then both attempt finalize simultaneously.
 * Expected: exactly one succeeds, the other fails with 23505 -> mapped to phone_taken (409).
 */

import { pool } from '../../src/shared/db/pool';
import crypto from 'crypto';
import bcrypt from 'bcrypt';

interface PgError extends Error {
  code?: string;
  constraint?: string;
}

const TEST_PHONE = '+923001234567';
const TEST_EMAIL_B = 'userb@race.test';
const TEST_EMAIL_C = 'userc@race.test';
const TEST_USERNAME_B = 'userb_race';
const TEST_USERNAME_C = 'userc_race';

async function runRaceTest() {
  console.log('\n🧪 LIVE RACE TEST: Concurrent finalize with same NEW phone\n');
  console.log('Scope: phone_number IS NOT NULL AND is_verified = TRUE');
  console.log('No pre-existing user with this phone - pure concurrent race\n');

  // Step 1: Create two registration sessions B and C with the SAME phone number
  // Both at step 7 (complete), neither has a pre-existing users row
  const sessionIdB = crypto.randomBytes(24).toString('hex');
  const sessionIdC = crypto.randomBytes(24).toString('hex');
  const expiresAt = new Date(Date.now() + 45 * 60 * 1000);
  const hash = await bcrypt.hash('password123', 12);

  console.log('1. Creating two registration sessions at finalize step (step 7) with SAME phone...');
  await pool.query(
    `INSERT INTO registration_sessions (id, email, email_verified, username, first_name, last_name, date_of_birth, password_hash, phone_number, phone_verified, accepted_terms, terms_accepted_at, current_step, status, expires_at)
     VALUES ($1,$2,TRUE,$3,$4,$5,$6,$7,$8,TRUE,TRUE,now(),7,'active',$9),
            ($10,$11,TRUE,$12,$13,$14,$15,$16,$8,TRUE,TRUE,now(),7,'active',$17)`,
    [
      sessionIdB, TEST_EMAIL_B, TEST_USERNAME_B, 'User', 'B', '2000-01-01', hash, TEST_PHONE, expiresAt,
      sessionIdC, TEST_EMAIL_C, TEST_USERNAME_C, 'User', 'C', '2000-01-01', hash, expiresAt
    ]
  );
  console.log('   ✓ Session B:', sessionIdB);
  console.log('   ✓ Session C:', sessionIdC);

  // Step 2: Simulate concurrent finalize - both try to insert into users with the same phone
  // We'll use two separate transactions in parallel
  console.log('\n2. Firing concurrent finalize transactions (race condition)...');

  async function finalizeSession(sessionId: string, label: string) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Once-only guard (status flip)
      const flipped = await client.query(
        `UPDATE registration_sessions SET status = 'finalizing' WHERE id = $1 AND status = 'active' RETURNING id`,
        [sessionId]
      );
      if (flipped.rowCount !== 1) {
        await client.query('ROLLBACK');
        return { label, success: false, reason: 'session not active/already finalized' };
      }
      // Try to insert user - this is where the unique violation will happen for the loser
      const email = label === 'B' ? TEST_EMAIL_B : TEST_EMAIL_C;
      const username = label === 'B' ? TEST_USERNAME_B : TEST_USERNAME_C;
      const result = await client.query(
        `INSERT INTO users (first_name, last_name, username, email, password_hash, date_of_birth, phone_number, is_verified, is_phone_verified, accepted_terms, terms_accepted_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7, TRUE, TRUE, TRUE, now())
         RETURNING id, username, email, phone_number, is_verified`,
        ['User', label, username, email, hash, '2000-01-01', TEST_PHONE]
      );
      await client.query(`DELETE FROM registration_sessions WHERE id = $1`, [sessionId]);
      await client.query('COMMIT');
      return { label, success: true, user: result.rows[0] };
    } catch (err) {
      await client.query('ROLLBACK');
      const pgErr = err as PgError;
      return { label, success: false, error: pgErr };
    } finally {
      client.release();
    }
  }

  // Fire both at exactly the same time
  const [resultB, resultC] = await Promise.all([
    finalizeSession(sessionIdB, 'B'),
    finalizeSession(sessionIdC, 'C'),
  ]);

  console.log('\n3. Results:');
  console.log('   Session B:', resultB.success ? '✓ SUCCESS' : `✗ FAILED (${resultB.error?.code || resultB.reason})`);
  console.log('   Session C:', resultC.success ? '✓ SUCCESS' : `✗ FAILED (${resultC.error?.code || resultC.reason})`);

  const successCount = [resultB, resultC].filter(r => r.success).length;
  const pgErrorCount = [resultB, resultC].filter(r => !r.success && r.error?.code === '23505').length;

  console.log('\n📊 Summary:');
  console.log('   Successful finalizes:', successCount);
  console.log('   PG unique violations (23505):', pgErrorCount);

  if (successCount === 1 && pgErrorCount === 1) {
    console.log('\n✅ RACE TEST PASSED: Exactly one succeeded, one got 23505 unique violation');
    console.log('   The DB partial unique index correctly prevents duplicate verified phones.');
  } else {
    console.log('\n❌ RACE TEST FAILED: Unexpected outcome');
  }

  // Cleanup
  await pool.query(`DELETE FROM users WHERE email IN ($1, $2)`, [TEST_EMAIL_B, TEST_EMAIL_C]);
  console.log('\n🧹 Cleaned up test users');
  await pool.end();
  process.exit(successCount === 1 && pgErrorCount === 1 ? 0 : 1);
}

runRaceTest().catch(err => {
  console.error('Test crashed:', err);
  pool.end();
  process.exit(1);
});