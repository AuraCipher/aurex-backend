#!/usr/bin/env node

/**
 * Concurrent Replay Attack Test
 *
 * Verifies that the atomic nonce consumption in serviceAuthService.ts
 * correctly handles genuinely parallel requests with the same token.
 *
 * Expected: exactly 1 request succeeds (200), all others are rejected (403).
 */

const BACKEND = process.env.BACKEND_URL || 'http://localhost:9000';
const API_KEY = process.env.INTERNAL_API_KEY || 'dev-internal-key';
const CONCURRENCY = parseInt(process.env.CONCURRENCY || '10', 10);

async function issueToken() {
  const resp = await fetch(`${BACKEND}/api/v1/internal/token`, {
    method: 'POST',
    headers: {
      'X-Internal-Api-Key': API_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      uid: 1,
      scope: 'notes:list',
      tid: 'test-concurrent-replay',
    }),
  });
  if (!resp.ok) throw new Error(`Token issuance failed: ${resp.status}`);
  const data = await resp.json();
  return data.token;
}

async function main() {
  console.log(`=== Concurrent Replay Test ===`);
  console.log(`Backend: ${BACKEND}`);
  console.log(`Concurrency: ${CONCURRENCY}`);
  console.log('');

  // Step 1: Issue one token
  console.log('Issuing token...');
  const token = await issueToken();
  console.log(`Token issued. Length: ${token.length} chars`);
  console.log('');

  // Step 2: Fire N parallel requests with the SAME token
  // Use Promise.allSettled so every rejection is captured
  console.log(`Firing ${CONCURRENCY} parallel requests with the same token...`);
  const requests = Array.from({ length: CONCURRENCY }, () =>
    fetch(`${BACKEND}/api/v1/notes`, {
      headers: { 'X-Service-Token': token },
    }).then(async (r) => {
      const body = await r.text();
      return { status: r.status, body: body.substring(0, 80) };
    })
  );

  const results = await Promise.allSettled(requests);
  const statuses = results.map(r =>
    r.status === 'fulfilled' ? r.value : { status: `error:${r.reason?.message || 'unknown'}`, body: '' }
  );

  // Step 3: Analyze
  const counts = {};
  for (const r of statuses) {
    counts[r.status] = (counts[r.status] || 0) + 1;
  }

  console.log('');
  console.log('Response distribution:');
  for (const [status, count] of Object.entries(counts)) {
    console.log(`  ${status}: ${count}`);
  }
  console.log('');

  const successCount = counts[200] || 0;
  const expectedSuccess = 1;
  const expectedRejected = CONCURRENCY - 1;
  const rejectedCount = counts[403] || 0;

  if (successCount === expectedSuccess && rejectedCount === expectedRejected) {
    console.log(`✅ PASS: Exactly ${expectedSuccess} success, ${expectedRejected} rejected (replay protection works)`);
    process.exit(0);
  } else if (successCount === expectedSuccess && rejectedCount > expectedRejected) {
    console.log(`✅ PASS: Exactly ${expectedSuccess} success (extra rejections came from other configured middleware)`);
    process.exit(0);
  } else if (successCount > 1) {
    console.log(`❌ FAIL: ${successCount} requests succeeded — replay defense is broken`);
    process.exit(1);
  } else {
    console.log(`❌ FAIL: Unexpected distribution (expected ${expectedSuccess} success, ${expectedRejected} rejected)`);
    console.log('Diagnostics:');
    statuses.slice(0, 3).forEach((r, i) => {
      console.log(`  Request ${i + 1}: status=${r.status}, body=${r.body}`);
    });
    process.exit(1);
  }
}

main().catch(err => {
  console.error('FATAL:', err.message || err);
  process.exit(1);
});
