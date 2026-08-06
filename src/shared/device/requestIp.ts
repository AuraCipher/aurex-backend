import { Request } from "express";
import { config } from "../config/config";

/**
 * Normalize an IPv6-mapped IPv4 (`::ffff:a.b.c.d`) to the plain IPv4 form so
 * logs and geo lookups stay readable.
 */
function normalizeIp(raw: string): string {
  const mapped = raw.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  return mapped?.[1] ?? raw;
}

/**
 * Resolve the true client IP for a request.
 *
 * - `config.trust_proxy` true (`TRUST_PROXY=1`): reads the FIRST entry of the
 *   X-Forwarded-For header (the entry appended by the trusted edge proxy) and
 *   falls back to the socket peer if the header is absent/empty.
 * - otherwise: uses `req.socket.remoteAddress` and NEVER consults
 *   client-supplied `x-forwarded-for`. Without the trust flag the header is
 *   trivially spoofable, so it is ignored entirely.
 *
 * Never throws: a degraded/missing peer still yields "0.0.0.0" so callers can
 * proceed to geo lookup (which also degrades safely).
 */
export function clientIp(req: Request): string {
  if (config.trust_proxy) {
    const forwarded = req.headers["x-forwarded-for"];
    if (typeof forwarded === "string" && forwarded.trim().length > 0) {
      const first = forwarded.split(",")[0]?.trim();
      if (first) return normalizeIp(first);
    }
  }

  const peer = req.socket?.remoteAddress;
  if (peer) return normalizeIp(peer);

  return req.ip ?? "0.0.0.0";
}
