import { config } from "../config/config";

const EARTH_RADIUS_KM = 6371;

/**
 * Great-circle distance between two lat/lon points (km) via the haversine
 * formula. Used only for the impossible-travel heuristic, so millimetre
 * precision is irrelevant.
 */
export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number): number => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export interface ImpossibleTravelOpts {
  /** Last known trusted-device peak (lat/lon). */
  lastLat: number;
  lastLon: number;
  /** When that peak was recorded. */
  lastSeenAt: Date;
  /** Current request geo. */
  curLat: number;
  curLon: number;
  /** Overridable clock for tests. Defaults to Date.now(). */
  now?: number;
}

/**
 * Impossible-travel check. Returns true only when BOTH thresholds are exceeded:
 *   - distance > IMPOSSIBLE_TRAVEL_DISTANCE_KM (default 250)
 *   - implied speed > IMPOSSIBLE_TRAVEL_SPEED_KMH (default 1100)
 *
 * Rationale (why BOTH, why these numbers):
 *   - 1100 km/h exceeds the fastest commercial jet cruise (~920–1000 km/h) and
 *     is ~8× a car — physically infeasible for the account owner.
 *   - The 250 km floor absorbs GPS noise (±15 km), mobile roaming (±tens of km)
 *     and flat-region false positives; a same-city/same-country "geometric
 *     travel" case can never trigger.
 *   - Requiring the two thresholds together means any time-gap login (a device
 *     seen days ago on the other side of the world) is FINE — only a login that
 *     is both far AND fast within a short window is blocked. `elapsedH` is
 *     floored at 1 second so a near-zero gap can't divide by zero or inflate.
 */
export function isImpossibleTravel(opts: ImpossibleTravelOpts): boolean {
  const now = opts.now ?? Date.now();
  const elapsedMs = Math.max(now - new Date(opts.lastSeenAt).getTime(), 1000);
  const elapsedH = elapsedMs / 3.6e6;

  const distanceKm = haversineKm(
    opts.lastLat,
    opts.lastLon,
    opts.curLat,
    opts.curLon
  );

  const speedKmh = distanceKm / elapsedH;

  return (
    distanceKm > config.impossible_travel_distance_km &&
    speedKmh > config.impossible_travel_speed_kmh
  );
}
