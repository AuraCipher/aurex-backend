export type ActivityCategory =
  | "registration" | "login" | "device" | "recovery" | "security" | "otp";

export type ActivityOutcome = "success" | "failure" | "blocked" | "attempt";

export interface LogEventInput {
  userId: number | null;
  eventType: string;
  category: ActivityCategory;
  outcome: ActivityOutcome;
  ipAddress?: string | null;
  deviceId?: string | null;
  geoCity?: string | null;
  geoCountry?: string | null;
  riskScore?: number | null;
  /** Flexible per-event detail. Use `device_name` (friendly label, e.g.
   * "Samsung Galaxy S21") when the event concerns a device — it is surfaced
   * (safe) on the user security screen. Raw identifiers go in `deviceId`. */
  metadata?: Record<string, unknown>;
}

export interface ActivityRow {
  id: number;
  user_id: number | null;
  event_type: string;
  category: ActivityCategory;
  outcome: ActivityOutcome;
  ip_address: string | null;
  device_id: string | null;
  geo_city: string | null;
  geo_country: string | null;
  risk_score: number | null;
  metadata: Record<string, unknown>;
  user_visible: boolean;
  created_at: Date;
}

export interface SecurityActivityRow {
  id: number;
  event_type: string;
  category: ActivityCategory;
  outcome: ActivityOutcome;
  created_at: Date;
  /** Friendly device label (e.g. "Samsung Galaxy S21") from metadata — safe to show. */
  device_name: string | null;
  /** Display-safe location (city/country) — what a real security screen shows, never raw IP. */
  geo_city: string | null;
  geo_country: string | null;
}

export interface ActivityFilter {
  userId?: number;
  eventType?: string;
  category?: ActivityCategory;
  outcome?: ActivityOutcome;
  from?: string;
  to?: string;
}

export interface Pagination {
  limit: number;
  offset: number;
}

export interface ActivityPage<T> {
  rows: T[];
  total: number;
}
