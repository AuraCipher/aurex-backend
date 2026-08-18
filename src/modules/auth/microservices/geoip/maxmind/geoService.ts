import maxmind, { Reader, CityResponse, AsnResponse } from "maxmind";
import { config } from "../../../../../shared/config/config";
import type { GeoIpProvider, GeoLookup } from "../contract";

/**
 * Self-hosted MaxMind GeoIP lookups (geolocation + ASN) for the device/location
 * memory layer.
 *
 * Designed to DEGRADE, never throw:
 *  - no GEOIP_MMDB_PATH configured
 *  - the mmdb file is missing or the reader fails to open
 *  - the IP is absent (`0.0.0.0`) or not found in the database
 * each yields an all-`null` GeoLookup, which the login decision tree treats as
 * "location unknown" (step-up proceeds without impossible-travel). A GeoDB
 * outage must never break logins.
 *
 * Readers are opened lazily and cached as module promises (one open each) with
 * `watchForUpdates: true` so the twice-monthly `geoipupdate` drop-in is
 * reloaded automatically. The City DB is required for lat/lon/city/country; the
 * ASN DB (GEOIP_ASN_MMDB_PATH) is optional — skipped when unset.
 */
const EMPTY_LOOKUP: GeoLookup = { lat: null, lon: null, city: null, country: null, asn: null };

let cityReaderPromise: Promise<Reader<CityResponse> | null> | null = null;
let asnReaderPromise: Promise<Reader<AsnResponse> | null> | null = null;

function openCityReader(): Promise<Reader<CityResponse> | null> {
  if (!config.geoip_mmdb_path) return Promise.resolve(null);
  return maxmind
    .open<CityResponse>(config.geoip_mmdb_path, { watchForUpdates: true })
    .catch(() => null);
}

function openAsnReader(): Promise<Reader<AsnResponse> | null> {
  if (!config.geoip_asn_mmdb_path) return Promise.resolve(null);
  return maxmind
    .open<AsnResponse>(config.geoip_asn_mmdb_path, { watchForUpdates: true })
    .catch(() => null);
}

function getCityReader(): Promise<Reader<CityResponse> | null> {
  cityReaderPromise ??= openCityReader();
  return cityReaderPromise;
}

function getAsnReader(): Promise<Reader<AsnResponse> | null> {
  asnReaderPromise ??= openAsnReader();
  return asnReaderPromise;
}

/**
 * True when a GeoIP path is configured. (Reader-open failures are absorbed by
 * lookupGeo, which then returns nulls — geoEnabled only checks configuration.)
 */
export function geoEnabled(): boolean {
  return Boolean(config.geoip_mmdb_path);
}

/**
 * Resolve an IP to a GeoLookup. Never throws. Unknown/degraded inputs yield
 * all-null fields.
 */
export async function lookupGeo(ip: string): Promise<GeoLookup> {
  if (!config.geoip_mmdb_path || !ip || ip === "0.0.0.0") {
    return EMPTY_LOOKUP;
  }

  try {
    const cityReader = await getCityReader();
    const record = cityReader?.get(ip);
    if (!record) return EMPTY_LOOKUP;

    const lookup: GeoLookup = {
      lat: record.location?.latitude ?? null,
      lon: record.location?.longitude ?? null,
      city: record.city?.names?.en ?? null,
      country: record.country?.iso_code ?? null,
      asn: null,
    };

    if (config.geoip_asn_mmdb_path) {
      const asnReader = await getAsnReader();
      const asnRecord = asnReader?.get(ip);
      if (asnRecord) {
        lookup.asn = String(asnRecord.autonomous_system_number);
      }
    }

    return lookup;
  } catch {
    return EMPTY_LOOKUP;
  }
}

/**
 * MaxMind provider instance satisfying the geoip category contract.
 * Internal helpers (geoEnabled etc.) stay file-local — not part of the
 * public category surface.
 */
export const maxmindGeoIpProvider: GeoIpProvider = {
  lookup: lookupGeo,
};
