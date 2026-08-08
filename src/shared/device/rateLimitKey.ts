import type { Request } from "express";
import { ipKeyGenerator } from "express-rate-limit";
import { clientIp } from "../device/requestIp";

/**
 * Rate-limit key for a request's real client IP.
 *
 * Combines two concerns that neither helper solves alone:
 *  - `clientIp` honours TRUST_PROXY and reads X-Forwarded-For, so behind a
 *    reverse proxy the fleet does not collapse into one shared bucket (the
 *    express-rate-limit default keys on req.ip, which is the socket peer).
 *  - `ipKeyGenerator` groups real IPv6 addresses by /56 (express-rate-limit's
 *    own default). Without it, a custom keyGenerator that returns a raw IPv6
 *    address lets every address in a residential /64 burn its own budget —
 *    effectively infinite attempts for any attacker with an IPv6 allocation.
 *
 * Do NOT change `clientIp` itself: GeoIP and device fingerprinting need the
 * exact address. Only rate-limit keys go through this wrapper.
 */
export function clientIpKey(req: Request): string {
  return ipKeyGenerator(clientIp(req));
}
