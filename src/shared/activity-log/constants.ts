import type { ActivityCategory, ActivityOutcome } from "./contract";

export const LIMIT_CAP = 200;
export const DEFAULT_LIMIT = 50;
export const DEFAULT_OFFSET = 0;

export const ACTIVITY_CATEGORIES: readonly ActivityCategory[] = [
  "registration", "login", "device", "recovery", "security", "otp",
] as const;

export const ACTIVITY_OUTCOMES: readonly ActivityOutcome[] = [
  "success", "failure", "blocked", "attempt",
] as const;

// Curated allow-list of event types that may appear on the user's own security
// screen. Anything NOT listed here is fail-closed (hidden from users, visible
// only to admins via the full activity log).
export const USER_VISIBLE_EVENT_TYPES: ReadonlySet<string> = new Set([
  "login.new_device",
  "login.new_location",
  "login.failure_bad_password",
  "login.failure_account_not_found",
  "login.failure_locked",
  "login.blocked",
  "login.rate_limited",
  "device.registered",
  "device.revoked",
  "device.revoked_all",
  "recovery.consumed",
  "recovery.blocked",
  "recovery.failed",
  "security.alert_confirmed",
  "security.password_changed",
  "security.two_factor_enabled",
  "security.two_factor_disabled",
  "security.voice_lock_enabled",
  "security.voice_lock_disabled",
]);

export function isUserVisible(eventType: string): boolean {
  return USER_VISIBLE_EVENT_TYPES.has(eventType);
}
