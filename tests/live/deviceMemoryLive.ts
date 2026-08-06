#!/usr/bin/env node
/**
 * LIVE end-to-end test for the device/location memory layer.
 *
 * Requires a RUNNING backend (dev console email mode is expected) and a real
 * account in the DB. Exercises the full new-device flow over HTTP:
 *
 *   1. POST /login with a never-before-seen browser fingerprint
 *        → expect 202 { login_step_up_required: true, stepUpId, device_fingerprint }
 *          and NO token/session.
 *   2. Resolve the emailed 6-digit code from the backend console log.
 *   3. POST /login/step-up/verify { stepUpId, code, identifier, password }
 *        → expect 200 token (device is now trusted).
 *   4. POST /login again with the SAME fingerprint
 *        → expect 200 (trusted silent pass, NO step-up).
 *
 * Usage (from /home/hasan/aurex/backend):
 *   BASE_URL=http://localhost:9000 \
 *   IDENTIFIER=you@example.com PASSWORD='...' \
 *   LIVE_LOG=server.log \                       # console log containing [MAIL-CONSOLE] lines
 *   npx ts-node tests/live/deviceMemoryLive.ts
 *
 * If STEP_UP_CODE=123456 is provided it is used instead of the log. Note: run
 * the backend with TRUST_PROXY=0 for a deterministic local IP.
 *
 * Exit code 0 = PASS, 1 = FAIL.
 */

import * as fs from "fs";

const BASE_URL = process.env.BASE_URL || "http://localhost:9000";
const IDENTIFIER = process.env.IDENTIFIER || "";
const PASSWORD = process.env.PASSWORD || "";
const EMAIL = process.env.EMAIL || IDENTIFIER;
const STEP_UP_CODE = process.env.STEP_UP_CODE || "";
const LIVE_LOG = process.env.LIVE_LOG || "";

async function post(
  path: string,
  body: unknown,
  headers: Record<string, string>
): Promise<{ status: number; json: Record<string, unknown> }> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, json };
}

/** Last `[MAIL-CONSOLE] to=<EMAIL> otp=<NNNNNN>` in the provided log file. */
function readCodeFromLog(): string | null {
  if (!LIVE_LOG) return null;
  let lines: string[];
  try {
    lines = fs.readFileSync(LIVE_LOG, "utf8").split("\n");
  } catch {
    return null;
  }
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!line || !line.includes("[MAIL-CONSOLE]")) continue;
    const to = /to=<([^>]+)>/.exec(line);
    if (to && to[1] !== EMAIL) continue;
    const otp = /otp=<(\d{6})>/.exec(line);
    if (otp && otp[1]) return otp[1];
  }
  return null;
}

/** A distinctive header set kept identical across both logins (same fingerprint). */
function headersFor(seed: string): Record<string, string> {
  return {
    "user-agent": `AurexDeviceLiveTest/${seed} (Linux; Android 15) Chrome/124`,
    "accept-language": "en-US,en;q=0.9",
    accept: "text/html,application/xhtml+xml",
    "sec-ch-ua": `"AurexLive";v="1"`,
    "sec-ch-ua-mobile": "?1",
    "sec-ch-ua-platform": '"Android"',
  };
}

async function main() {
  if (!IDENTIFIER || !PASSWORD) {
    console.error("Usage: IDENTIFIER and PASSWORD are required");
    process.exit(1);
  }

  const seed = `ua-${Date.now()}`;
  const hdrs = headersFor(seed);
  const failures: string[] = [];
  const ok = (name: string) => console.log(`  ✓ ${name}`);
  const fail = (name: string, detail: unknown) => {
    failures.push(name);
    console.log(`  ✗ ${name}: ${JSON.stringify(detail)}`);
  };

  console.log("\n🧪 DEVICE MEMORY LIVE TEST — unknown device → step-up → trust → silent pass");
  console.log(`base=${BASE_URL} identifier=<${IDENTIFIER}> email=<${EMAIL}>`);
  console.log(`code source: ${STEP_UP_CODE ? "STEP_UP_CODE" : LIVE_LOG ? `LIVE_LOG=${LIVE_LOG}` : "NONE"}`);
  console.log(`fingerprint seed: ${seed}\n`);

  console.log("1. First login (new device) → expect 202 step-up, NO session");
  const first = await post("/api/v1/auth/login", { identifier: IDENTIFIER, password: PASSWORD }, hdrs);
  const stepUpId = String(first.json.stepUpId ?? first.json.step_up_id ?? "");
  const deviceFp = String(first.json.device_fingerprint ?? "");
  if (first.status === 202 && first.json.login_step_up_required === true) {
    ok(`202 step-up required (stepUpId=${stepUpId})`);
  } else {
    fail("first login → 202 step-up", { status: first.status, body: first.json });
  }
  if (first.json.token) fail("no session may be minted on step-up", "token present");

  let code = STEP_UP_CODE || readCodeFromLog() || "";
  if (!code) {
    fail("step-up code", "no STEP_UP_CODE and no [MAIL-CONSOLE] otp found in LIVE_LOG");
  }

  console.log("\n2. Step-up verify with the emailed code → expect 200 token");
  if (stepUpId && code) {
    const verify = await post("/api/v1/auth/login/step-up/verify", {
      stepUpId,
      code,
      identifier: IDENTIFIER,
      password: PASSWORD,
    }, hdrs);
    if (verify.status === 200 && verify.json.token) {
      ok("verify → 200 token");
    } else {
      fail("step-up verify", { status: verify.status, json: verify.json });
    }
  }

  console.log("\n3. Second login (SAME fingerprint) → expect 200 trusted silent pass");
  const second = await post("/api/v1/auth/login", { identifier: IDENTIFIER, password: PASSWORD }, hdrs);
  if (second.status === 200 && second.json.token) {
    ok("second login → 200 token (trusted)");
  } else if (second.status === 202) {
    fail("second login should NOT re-trigger step-up", second.json);
  } else {
    fail("second login", { status: second.status, json: second.json });
  }

  console.log(`\nDEVICE FINGERPRINT: ${deviceFp}\n`);
  console.log("NOTE: impossible-travel cannot be live-tested without the GeoLite2 City DB.");
  console.log("      Once GEOIP_MMDB_PATH is set, `UPDATE trusted_devices SET last_lat=…, last_lon=…, last_seen_at=now() - interval '30 min'` on a trusted row, then log in from a far-away IP to see the 403 impossible_travel lock.");

  if (failures.length === 0) {
    console.log("✅ PASS — device memory happy-path verified");
    process.exit(0);
  }
  console.log(`❌ FAIL — ${failures.length} step(s) failed`);
  process.exit(1);
}

main();