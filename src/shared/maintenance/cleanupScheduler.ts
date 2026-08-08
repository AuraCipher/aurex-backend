import { pool } from "../db/pool";
import { config } from "../config/config";

/**
 * Periodic orphaned-row sweeps.
 *
 * Every short-lived auth artifact in the schema is guarded by a LAZY per-request
 * expiry check: `getActiveSession` compares `expires_at` and throws, the OTP and
 * one-shot-token services do the same. Those checks reject a dead row but never
 * DELETE it, so the tables only grow:
 *
 *  - `registration_sessions` — abandoned mid-flow registrations. Only ever
 *    cleaned opportunistically, and only when someone happens to start a NEW
 *    registration (createRegistrationSession -> deleteExpiredSessions).
 *  - `login_otps` — step-up codes, never swept when a user simply gives up.
 *  - `login_alert_tokens` / `password_recovery_tokens` — single-use emailed
 *    tokens; an unclicked link is dead weight forever.
 *  - `sessions` — better-auth rows past their sliding expiry, plus rows past the
 *    absolute ceiling (see betterAuth.ts / jwtTokenVerifier). The verifier only
 *    REJECTS those; this is what reclaims them.
 *
 * Shape mirrors `startNonceCleanup` (service-auth): one `setInterval`, each
 * statement wrapped so a single failure cannot kill the timer, and a log line
 * only when rows were actually removed.
 *
 * A retention grace (`config.orphan_retention_hours`) is applied to everything
 * keyed on `expires_at`, so a request that arrives moments after expiry still
 * gets its precise "expired" error code instead of a confusing "not found".
 * `registration_otps` is absent by design: it is CASCADE-bound to
 * `registration_sessions`, so deleting a session takes its OTPs with it.
 */

interface SweepResult {
  label: string;
  deleted: number;
}

/** Run every sweep once. Exported so it can be tested (and triggered) directly. */
export async function runOrphanCleanup(): Promise<SweepResult[]> {
  const graceHours = config.orphan_retention_hours;
  const absoluteMaxSeconds = config.session_absolute_max_seconds;

  const sweeps: { label: string; sql: string; params: unknown[] }[] = [
    {
      label: "registration_sessions",
      // registration_otps rows cascade with the session.
      sql: `DELETE FROM registration_sessions
             WHERE expires_at < now() - ($1 || ' hours')::interval`,
      params: [graceHours],
    },
    {
      label: "login_otps",
      // Consumed AND expired rows both keep the retention grace so a late
      // double-submit still gets the precise "already used" / "expired" error
      // instead of a confusing "not found" after the next sweep.
      sql: `DELETE FROM login_otps
             WHERE (consumed_at IS NOT NULL AND consumed_at < now() - ($1 || ' hours')::interval)
                OR expires_at < now() - ($1 || ' hours')::interval`,
      params: [graceHours],
    },
    {
      label: "login_alert_tokens",
      sql: `DELETE FROM login_alert_tokens
             WHERE (consumed_at IS NOT NULL AND consumed_at < now() - ($1 || ' hours')::interval)
                OR expires_at < now() - ($1 || ' hours')::interval`,
      params: [graceHours],
    },
    {
      label: "password_recovery_tokens",
      sql: `DELETE FROM password_recovery_tokens
             WHERE (consumed_at IS NOT NULL AND consumed_at < now() - ($1 || ' hours')::interval)
                OR expires_at < now() - ($1 || ' hours')::interval`,
      params: [graceHours],
    },
    {
      label: "sessions",
      // Past the sliding expiry (plus grace) OR past the absolute ceiling that
      // activity can never extend. device_session_links cascade.
      sql: `DELETE FROM sessions
             WHERE "expiresAt" < now() - ($1 || ' hours')::interval
                OR "createdAt" < now() - ($2 || ' seconds')::interval`,
      params: [graceHours, absoluteMaxSeconds],
    },
  ];

  const results: SweepResult[] = [];

  for (const sweep of sweeps) {
    try {
      const result = await pool.query(sweep.sql, sweep.params);
      const deleted = result.rowCount ?? 0;
      results.push({ label: sweep.label, deleted });
      if (deleted > 0) {
        console.log(`[cleanup] removed ${deleted} orphaned ${sweep.label} row(s)`);
      }
    } catch (err) {
      // One failing table must never abort the remaining sweeps or the timer.
      console.error(
        `[cleanup] ${sweep.label} sweep failed:`,
        err instanceof Error ? err.message : err
      );
      results.push({ label: sweep.label, deleted: 0 });
    }
  }

  return results;
}

/**
 * Start the periodic sweep. Returns the timer so callers (and tests) can clear
 * it. `unref()` keeps the interval from holding the event loop open.
 *
 * Runs one sweep immediately so a backlog from downtime does not wait a full
 * interval before being reclaimed.
 */
export function startOrphanCleanup(intervalMs?: number): NodeJS.Timeout {
  const ms = intervalMs ?? config.orphan_cleanup_interval;
  void runOrphanCleanup();
  const timer = setInterval(() => {
    void runOrphanCleanup();
  }, ms);
  timer.unref();
  return timer;
}
