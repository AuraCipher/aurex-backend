/**
 * Phase D live adversarial verification — real HTTP against a booted server.
 *
 * Run with the server already up under the Phase D live-test env
 * (see scripts/run-phase-d-live-server.sh). This script seeds DB state,
 * fires requests, prints evidence lines, and exits non-zero on any miss.
 */
import crypto from "crypto";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import { Pool } from "pg";

dotenv.config();

const BASE = process.env.LIVE_BASE_URL || "http://127.0.0.1:9000";
const VPN_IP = "192.0.2.50"; // inside data/vpn/test-datacenter.txt
const CLEAN_IP = "198.51.100.10"; // TEST-NET-2, not in fixture
const DEVICE_ID = "phase-d-live-device-vpn-001";
const DEVICE_FP = crypto.createHash("sha256").update(DEVICE_ID).digest("hex");
const CAP_FP = crypto
  .createHash("sha256")
  .update("phase-d-live-cap-device-001")
  .digest("hex");
const PASSWORD = "PhaseD-Live-Test-Passw0rd!";
const TURNSTILE_DUMMY = "XXXX.DUMMY.TOKEN.XXXX";

const results: Array<{ name: string; ok: boolean; detail: string }> = [];

function evidence(name: string, ok: boolean, detail: string): void {
  results.push({ name, ok, detail });
  const tag = ok ? "PASS" : "FAIL";
  console.log(`\n[${tag}] ${name}\n  ${detail}`);
}

async function httpJson(
  method: string,
  path: string,
  body: Record<string, unknown> | null,
  headers: Record<string, string> = {}
): Promise<{ status: number; json: Record<string, unknown>; raw: string }> {
  const init: RequestInit = {
    method,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...headers,
    },
  };
  if (body) init.body = JSON.stringify(body);
  const res = await fetch(`${BASE}${path}`, init);
  const raw = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    /* non-json */
  }
  return { status: res.status, json, raw };
}

function authHeaders(ip: string, deviceId: string): Record<string, string> {
  return {
    "X-Forwarded-For": ip,
    "X-Device-Id": deviceId,
    "User-Agent": "PhaseD-LiveVerify/1.0",
    "Accept-Language": "en-US,en",
    Accept: "application/json",
  };
}

async function seed(pool: Pool): Promise<{
  vpnUserId: number;
  vpnEmail: string;
  cleanUserId: number;
  cleanEmail: string;
}> {
  const hash = await bcrypt.hash(PASSWORD, 12);
  const stamp = Date.now().toString(36);
  const vpnEmail = `phased.vpn.${stamp}@livetest.local`;
  const cleanEmail = `phased.clean.${stamp}@livetest.local`;
  const vpnUser = `pdvpn_${stamp}`;
  const cleanUser = `pdclean_${stamp}`;

  // Cleanup leftovers from prior runs (same email pattern)
  await pool.query(
    `DELETE FROM users WHERE email LIKE 'phased.%@livetest.local' OR username LIKE 'pdvpn_%' OR username LIKE 'pdclean_%' OR username LIKE 'pdcap_%'`
  );

  const vpnIns = await pool.query<{ id: number }>(
    `INSERT INTO users
       (first_name, last_name, username, email, password_hash,
        is_verified, is_phone_verified, accepted_terms, pending_review)
     VALUES ('Phase','D', $1, $2, $3, TRUE, TRUE, TRUE, FALSE)
     RETURNING id`,
    [vpnUser, vpnEmail, hash]
  );
  const vpnUserId = vpnIns.rows[0]!.id;

  await pool.query(
    `INSERT INTO trusted_devices
       (user_id, device_fingerprint, last_ip, last_seen_at, first_seen_at,
        last_city, last_country, last_lat, last_lon, trust_status, is_current)
     VALUES ($1, $2, $3, now(), now(), 'TestCity', 'PK', 33.7, 73.0, 'trusted', TRUE)
     ON CONFLICT (user_id, device_fingerprint) DO UPDATE
       SET trust_status = 'trusted', last_seen_at = now(), is_current = TRUE`,
    [vpnUserId, DEVICE_FP, CLEAN_IP]
  );

  const cleanIns = await pool.query<{ id: number }>(
    `INSERT INTO users
       (first_name, last_name, username, email, password_hash,
        is_verified, is_phone_verified, accepted_terms, pending_review)
     VALUES ('Phase','D', $1, $2, $3, TRUE, TRUE, TRUE, FALSE)
     RETURNING id`,
    [cleanUser, cleanEmail, hash]
  );
  const cleanUserId = cleanIns.rows[0]!.id;
  await pool.query(
    `INSERT INTO trusted_devices
       (user_id, device_fingerprint, last_ip, last_seen_at, first_seen_at,
        last_city, last_country, last_lat, last_lon, trust_status, is_current)
     VALUES ($1,$2,$3,now(),now(),'TestCity','PK',33.7,73.0,'trusted',TRUE)
     ON CONFLICT (user_id, device_fingerprint) DO UPDATE
       SET trust_status = 'trusted', last_seen_at = now(), is_current = TRUE`,
    [cleanUserId, DEVICE_FP, CLEAN_IP]
  );

  return { vpnUserId, vpnEmail, cleanUserId, cleanEmail };
}

async function testVpnCaptchaRequired(email: string): Promise<void> {
  const r = await httpJson(
    "POST",
    "/api/v1/auth/login",
    { identifier: email, password: PASSWORD },
    authHeaders(VPN_IP, DEVICE_ID)
  );
  const ok =
    r.status === 202 &&
    r.json.code === "captcha_required" &&
    r.json.captcha_required === true &&
    r.json.captcha_action === "login";
  evidence(
    "A) VPN/datacenter IP → Medium → captcha_required",
    ok,
    `status=${r.status} body=${JSON.stringify(r.json)} xff=${VPN_IP}`
  );
}

async function testCaptchaInvalid(email: string): Promise<void> {
  // Server must be on always-FAIL Turnstile secret for this assertion, OR we
  // send a token Cloudflare rejects under always-pass. Prefer: with always-pass
  // secret, an empty/missing token already returns captcha_required; for invalid
  // we call verify with a replayed/garbage token against Cloudflare live.
  // When TURNSTILE_SECRET is always-pass (1x…AA), Cloudflare accepts ANY string.
  // So invalid-token rejection is verified by switching expectation:
  //   - missing token → captcha_required (no network)
  //   - with always-fail secret (separate server mode) → captcha_failed
  // This function assumes LIVE_TURNSTILE_MODE=fail when set.
  const mode = process.env.LIVE_TURNSTILE_MODE || "pass";
  const r = await httpJson(
    "POST",
    "/api/v1/auth/login",
    {
      identifier: email,
      password: PASSWORD,
      cf_turnstile_response: TURNSTILE_DUMMY,
    },
    authHeaders(VPN_IP, DEVICE_ID)
  );

  if (mode === "fail") {
    const ok =
      r.status === 400 &&
      (r.json.code === "captcha_failed" ||
        (r.json as { errors?: unknown }).errors !== undefined ||
        String(r.raw).includes("captcha"));
    // createHttpError may nest code on error object — check both
    const code =
      (r.json.code as string | undefined) ||
      ((r.json as { error?: { code?: string } }).error?.code);
    evidence(
      "B) CAPTCHA invalid/fail-secret → captcha_failed",
      r.status === 400 && (code === "captcha_failed" || ok),
      `status=${r.status} code=${code} body=${JSON.stringify(r.json)}`
    );
  } else {
    // pass mode: dummy token accepted → step_up forced
    const ok =
      r.status === 202 &&
      (r.json.code === "login_step_up_required" ||
        r.json.login_step_up_required === true);
    evidence(
      "B) CAPTCHA always-pass secret + dummy token → step_up",
      ok,
      `status=${r.status} body=${JSON.stringify(r.json)}`
    );
  }
}

async function testCaptchaMissing(email: string): Promise<void> {
  const r = await httpJson(
    "POST",
    "/api/v1/auth/login",
    { identifier: email, password: PASSWORD },
    authHeaders(VPN_IP, DEVICE_ID)
  );
  const ok = r.status === 202 && r.json.code === "captcha_required";
  evidence(
    "B2) CAPTCHA missing token → captcha_required (no silent allow)",
    ok,
    `status=${r.status} body=${JSON.stringify(r.json)}`
  );
}

async function testCleanLogin(email: string): Promise<void> {
  const r = await httpJson(
    "POST",
    "/api/v1/auth/login",
    { identifier: email, password: PASSWORD },
    authHeaders(CLEAN_IP, DEVICE_ID)
  );
  const ok =
    r.status === 200 &&
    r.json.success === true &&
    typeof r.json.token === "string";
  evidence(
    "C) Non-VPN IP + known device → Low → 200 session (no captcha)",
    ok,
    `status=${r.status} hasToken=${typeof r.json.token === "string"} code=${r.json.code ?? "n/a"}`
  );
}

async function testDeviceCap(pool: Pool): Promise<void> {
  const hash = await bcrypt.hash(PASSWORD, 12);
  const stamp = Date.now().toString(36);
  const ids: number[] = [];

  // Seed 3 finalized accounts counting against CAP_FP
  for (let i = 0; i < 3; i++) {
    const u = await pool.query<{ id: number }>(
      `INSERT INTO users
         (first_name, last_name, username, email, password_hash,
          is_verified, is_phone_verified, accepted_terms, pending_review,
          registration_fingerprint)
       VALUES ('Cap','Seed', $1, $2, $3, TRUE, TRUE, TRUE, FALSE, $4)
       RETURNING id`,
      [
        `pdcap_${stamp}_${i}`,
        `phased.cap.${stamp}.${i}@livetest.local`,
        hash,
        CAP_FP,
      ]
    );
    ids.push(u.rows[0]!.id);
    await pool.query(
      `INSERT INTO device_registrations (device_fingerprint, user_id, ip)
       VALUES ($1,$2,$3)`,
      [CAP_FP, u.rows[0]!.id, "203.0.113.99"]
    );
  }

  const countBefore = await pool.query<{ c: string }>(
    `SELECT COUNT(*)::text AS c FROM device_registrations WHERE device_fingerprint=$1`,
    [CAP_FP]
  );
  const atCap = parseInt(countBefore.rows[0]!.c, 10) >= 3;

  // Create a complete registration_session ready for finalize
  const sessionId = crypto.randomBytes(24).toString("hex");
  const pendingEmail = `phased.cap.${stamp}.new@livetest.local`;
  await pool.query(
    `INSERT INTO registration_sessions
       (id, email, email_verified, first_name, last_name, username, date_of_birth,
        password_hash, phone_number, phone_verified, accepted_terms, terms_accepted_at,
        current_step, status, expires_at, device_fingerprint, registration_ip)
     VALUES
       ($1,$2,TRUE,'Cap','Trip',$3,'2000-01-01',$4,$5,TRUE,TRUE,now(),7,'active',
        now() + interval '1 hour', $6, '203.0.113.99')`,
    [
      sessionId,
      pendingEmail,
      `pdcap_new_${stamp}`,
      hash,
      `+92300${String(Date.now()).slice(-7)}`,
      CAP_FP,
    ]
  );

  const fin = await httpJson(
    "POST",
    "/api/v1/auth/register/finalize",
    { registration_session_id: sessionId },
    authHeaders(CLEAN_IP, "phase-d-live-cap-device-001")
  );

  const data = (fin.json.data ?? {}) as Record<string, unknown>;
  const pending =
    fin.status === 201 &&
    data.pending_review === true &&
    String(fin.json.message ?? "").toLowerCase().includes("pending");

  // Confirm DB flag
  const dbUser = await pool.query<{ pending_review: boolean; id: number }>(
    `SELECT id, pending_review FROM users WHERE email=$1`,
    [pendingEmail]
  );
  const flagged = dbUser.rows[0]?.pending_review === true;
  const newId = dbUser.rows[0]?.id;

  // Cap table must NOT have grown (pending accounts are excluded)
  const countAfter = await pool.query<{ c: string }>(
    `SELECT COUNT(*)::text AS c FROM device_registrations WHERE device_fingerprint=$1`,
    [CAP_FP]
  );
  const stillThree = countAfter.rows[0]!.c === "3";

  evidence(
    "D) Per-device cap trip → 201 pending_review (not crash, not silent allow)",
    atCap && pending && flagged && stillThree,
    `atCap=${atCap} http=${fin.status} pending_review=${data.pending_review} ` +
      `dbFlag=${flagged} device_registrations=${countAfter.rows[0]!.c} ` +
      `body=${JSON.stringify(fin.json).slice(0, 400)}`
  );

  if (newId) {
    const login = await httpJson(
      "POST",
      "/api/v1/auth/login",
      { identifier: pendingEmail, password: PASSWORD },
      authHeaders(CLEAN_IP, "phase-d-live-cap-device-001")
    );
    const code =
      (login.json.code as string | undefined) ||
      ((login.json as { error?: { code?: string } }).error?.code);
    // Error middleware shape may put code on the error object
    const blocked =
      login.status === 403 &&
      (code === "account_pending_review" ||
        String(login.raw).includes("account_pending_review") ||
        String(login.raw).includes("pending review"));
    evidence(
      "D2) Pending-review account cannot log in",
      blocked,
      `status=${login.status} code=${code} body=${login.raw.slice(0, 300)}`
    );
  } else {
    evidence("D2) Pending-review account cannot log in", false, "no user id");
  }

  // Keep ids for cleanup note
  void ids;
}

async function testRiskEventLogged(pool: Pool, userId: number): Promise<void> {
  const rows = await pool.query(
    `SELECT score, tier, reasons, vpn_detected, device_known
       FROM login_risk_events
      WHERE user_id=$1
      ORDER BY created_at DESC
      LIMIT 3`,
    [userId]
  );
  const medium = rows.rows.find(
    (r) => r.tier === "medium" && r.vpn_detected === true
  );
  evidence(
    "E) login_risk_events persisted for Medium VPN login",
    Boolean(medium),
    `rows=${JSON.stringify(rows.rows)}`
  );
}

async function main(): Promise<void> {
  console.log(`Phase D live adversarial verify → ${BASE}`);
  console.log(`TURNSTILE mode: ${process.env.LIVE_TURNSTILE_MODE || "pass"}`);

  // Health
  const health = await fetch(`${BASE}/health`).catch(() => null);
  if (!health || !health.ok) {
    console.error("Server not healthy — aborting");
    process.exit(2);
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const seeded = await seed(pool);

    await testVpnCaptchaRequired(seeded.vpnEmail);
    await testCaptchaMissing(seeded.vpnEmail);
    await testCaptchaInvalid(seeded.vpnEmail);
    await testCleanLogin(seeded.cleanEmail);
    await testRiskEventLogged(pool, seeded.vpnUserId);
    await testDeviceCap(pool);
  } finally {
    // Cleanup live-test users
    await pool.query(
      `DELETE FROM users WHERE email LIKE 'phased.%@livetest.local'`
    );
    await pool.end();
  }

  console.log("\n════════ SUMMARY ════════");
  for (const r of results) {
    console.log(`${r.ok ? "✓" : "✗"} ${r.name}`);
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
