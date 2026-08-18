/**
 * GeoIP category contract.
 *
 * One shared interface every geoip provider must satisfy. Callers import
 * `geoip` from ../microservices — never a provider file directly.
 */

/** Geo-resolution result. All fields null when degraded (unknown location). */
export interface GeoLookup {
  lat: number | null;
  lon: number | null;
  city: string | null;
  country: string | null;
  asn: string | null;
}

export interface GeoIpProvider {
  /** Resolve an IP to a GeoLookup. Never throws; degraded inputs yield nulls. */
  lookup(ip: string): Promise<GeoLookup>;
}