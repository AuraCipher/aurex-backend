import { pool } from "../db/pool";
import type {
  ActivityFilter,
  ActivityPage,
  ActivityRow,
  LogEventInput,
  Pagination,
  SecurityActivityRow,
} from "./contract";
import { isUserVisible, LIMIT_CAP } from "./constants";

/**
 * Fire-and-forget activity INSERT. Never throws, never blocks the caller —
 * mirrors logRiskEvent. Direct INSERT, no queue: at personal-project scale the
 * shared 10-conn pool absorbs fire-and-forget inserts on the hot login path;
 * queue infrastructure would be over-engineering. Tradeoff: at very high
 * volume each insert is one DB round-trip; batching adds complexity and
 * durability risk not justified now.
 */
export async function logEvent(input: LogEventInput): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO user_activity_log
         (user_id, event_type, category, outcome, ip_address, device_id,
          geo_city, geo_country, risk_score, metadata, user_visible)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        input.userId,
        input.eventType,
        input.category,
        input.outcome,
        input.ipAddress ?? null,
        input.deviceId ?? null,
        input.geoCity ?? null,
        input.geoCountry ?? null,
        input.riskScore ?? null,
        input.metadata ?? {},
        isUserVisible(input.eventType),
      ]
    );
  } catch (error) {
    console.error(
      `[activity] ${input.eventType} insert failed: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
}

export async function getFullActivityLog(
  filters: ActivityFilter,
  pagination: Pagination
): Promise<ActivityPage<ActivityRow>> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters.userId !== undefined) {
    params.push(filters.userId);
    conditions.push(`user_id = $${params.length}`);
  }
  if (filters.eventType !== undefined) {
    params.push(filters.eventType);
    conditions.push(`event_type = $${params.length}`);
  }
  if (filters.category !== undefined) {
    params.push(filters.category);
    conditions.push(`category = $${params.length}`);
  }
  if (filters.outcome !== undefined) {
    params.push(filters.outcome);
    conditions.push(`outcome = $${params.length}`);
  }
  if (filters.from !== undefined) {
    params.push(filters.from);
    conditions.push(`created_at >= $${params.length}`);
  }
  if (filters.to !== undefined) {
    params.push(filters.to);
    conditions.push(`created_at <= $${params.length}`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const limit = Math.min(pagination.limit, LIMIT_CAP);
  params.push(limit);
  const limitIdx = params.length;
  params.push(pagination.offset);
  const offsetIdx = params.length;

  const dataResult = await pool.query<ActivityRow>(
    `SELECT id, user_id, event_type, category, outcome, ip_address, device_id,
            geo_city, geo_country, risk_score, metadata, user_visible, created_at
       FROM user_activity_log
       ${where}
       ORDER BY created_at DESC
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    params
  );

  const countParams = params.slice(0, params.length - 2);
  const countResult = await pool.query<{ count: string }>(
    `SELECT COUNT(*) AS count FROM user_activity_log ${where}`,
    countParams
  );

  return {
    rows: dataResult.rows.map((row) => ({
      ...row,
      risk_score: row.risk_score === null ? null : Number(row.risk_score),
    })),
    total: parseInt(countResult.rows[0]?.count ?? "0", 10),
  };
}

/**
 * Privacy-safe projection for the user's own security screen: what happened,
 * when, on which device (friendly name), and from where (city/country).
 * Raw ip_address, device_id, metadata, risk_score are internal-only and never
 * leave the database for a normal authenticated user.
 */
export async function getSecurityActivity(
  userId: number,
  pagination: Pagination
): Promise<ActivityPage<SecurityActivityRow>> {
  const limit = Math.min(pagination.limit, LIMIT_CAP);
  const result = await pool.query<ActivityRow & { device_name: string | null }>(
    `SELECT id, event_type, category, outcome, created_at, metadata->>'device_name' AS device_name,
            geo_city, geo_country
       FROM user_activity_log
      WHERE user_id = $1 AND user_visible = true
      ORDER BY created_at DESC
      LIMIT $2 OFFSET $3`,
    [userId, limit, pagination.offset]
  );

  const countResult = await pool.query<{ count: string }>(
    `SELECT COUNT(*) AS count FROM user_activity_log
      WHERE user_id = $1 AND user_visible = true`,
    [userId]
  );

  return {
    rows: result.rows.map((row) => ({
      id: row.id,
      event_type: row.event_type,
      category: row.category,
      outcome: row.outcome,
      created_at: row.created_at,
      device_name: row.device_name ?? null,
      geo_city: row.geo_city,
      geo_country: row.geo_country,
    })),
    total: parseInt(countResult.rows[0]?.count ?? "0", 10),
  };
}
