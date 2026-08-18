import fs from "fs/promises";
import { config } from "../../../../../shared/config/config";
import type { VpnDetector, VpnDetectionResult } from "../contract";

/**
 * VPN / datacenter IP detection (Phase D).
 *
 * Primary: X4BNet CIDR lists (VPN_DATACENTER_LIST_PATH / VPN_ONLY_LIST_PATH).
 * Secondary: ASN match against config.vpn_known_asns when geo.asn is present.
 *
 * Never throws. detected: null means signal absent (not "clean").
 */

export interface VpnCheckResult {
  detected: boolean | null;
  source: "cidr" | "asn" | null;
}

/** Sorted [start₀, end₀, start₁, end₁, …] uint32 ranges. */
let vpnRangesPromise: Promise<Uint32Array | null> | null = null;

/** Test hook — reset the lazy cache between unit tests. */
export function _resetVpnCacheForTests(): void {
  vpnRangesPromise = null;
}

export function vpnEnabled(): boolean {
  return Boolean(
    config.vpn_datacenter_list_path || config.vpn_only_list_path
  );
}

function getVpnRanges(): Promise<Uint32Array | null> {
  vpnRangesPromise ??= loadVpnRanges();
  return vpnRangesPromise;
}

function parseIpv4ToUint32(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    octets.push(n);
  }
  return (
    ((octets[0]! << 24) | (octets[1]! << 16) | (octets[2]! << 8) | octets[3]!) >>>
    0
  );
}

/** Extract IPv4 from plain IPv4 or IPv4-mapped IPv6 (::ffff:a.b.c.d). */
function extractIpv4(ip: string): string | null {
  const trimmed = ip.trim();
  if (!trimmed || trimmed === "0.0.0.0") return null;

  const mapped = trimmed.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (mapped) return mapped[1] ?? null;

  if (trimmed.includes(":")) return null; // pure IPv6 — no signal

  if (parseIpv4ToUint32(trimmed) === null) return null;
  return trimmed;
}

function parseCidrLine(line: string): { start: number; end: number } | null {
  const raw = line.trim();
  if (!raw || raw.startsWith("#")) return null;
  const slash = raw.indexOf("/");
  if (slash <= 0) return null;
  const ipPart = raw.slice(0, slash);
  const prefixRaw = raw.slice(slash + 1);
  if (!/^\d{1,2}$/.test(prefixRaw)) return null;
  const n = Number(prefixRaw);
  if (!Number.isInteger(n) || n < 0 || n > 32) return null;
  const ipUint32 = parseIpv4ToUint32(ipPart);
  if (ipUint32 === null) return null;
  const mask = n === 0 ? 0 : (0xffffffff << (32 - n)) >>> 0;
  const start = (ipUint32 & mask) >>> 0;
  const end = (start | (~mask >>> 0)) >>> 0;
  return { start, end };
}

async function loadVpnRanges(): Promise<Uint32Array | null> {
  try {
    const paths = [
      config.vpn_datacenter_list_path,
      config.vpn_only_list_path,
    ].filter((p): p is string => Boolean(p && p.trim()));

    if (paths.length === 0) return null;

    const pairs: Array<{ start: number; end: number }> = [];
    for (const path of paths) {
      let content: string;
      try {
        content = await fs.readFile(path, "utf8");
      } catch (err) {
        console.error(
          `[vpn] failed to read ${path}: ${
            err instanceof Error ? err.message : String(err)
          }`
        );
        continue;
      }
      for (const line of content.split(/\r?\n/)) {
        const parsed = parseCidrLine(line);
        if (parsed) pairs.push(parsed);
      }
    }

    if (pairs.length === 0) return null;

    pairs.sort((a, b) => a.start - b.start);
    const arr = new Uint32Array(pairs.length * 2);
    for (let i = 0; i < pairs.length; i++) {
      arr[i * 2] = pairs[i]!.start;
      arr[i * 2 + 1] = pairs[i]!.end;
    }
    return arr;
  } catch (err) {
    console.error(
      `[vpn] loadVpnRanges failed: ${
        err instanceof Error ? err.message : String(err)
      }`
    );
    return null;
  }
}

function cidrContains(ranges: Uint32Array, q: number): boolean {
  // Binary search over even indices (start values) for largest start ≤ q.
  let lo = 0;
  let hi = ranges.length / 2 - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const start = ranges[mid * 2]!;
    if (start <= q) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (best < 0) return false;
  const end = ranges[best * 2 + 1]!;
  return q <= end;
}

export async function checkVpnIp(
  ip: string,
  asn: string | null
): Promise<VpnCheckResult> {
  try {
    // CIDR checked first (takes precedence for `source` when both fire).
    let cidrResult: VpnCheckResult = { detected: null, source: null };

    const ipv4 = extractIpv4(ip);
    if (ipv4) {
      const ranges = await getVpnRanges();
      if (ranges) {
        const q = parseIpv4ToUint32(ipv4);
        if (q !== null) {
          cidrResult = cidrContains(ranges, q)
            ? { detected: true, source: "cidr" }
            : { detected: false, source: "cidr" };
        }
      }
    }

    if (cidrResult.detected === true) {
      return cidrResult;
    }

    // ASN secondary: fires even when CIDR returned false or was unavailable.
    if (asn && config.vpn_known_asns.has(asn.trim())) {
      return { detected: true, source: "asn" };
    }

    // Pure IPv6 / empty / unparseable with no ASN → null (signal absent).
    if (!ipv4 && !(asn && config.vpn_known_asns.size > 0)) {
      return { detected: null, source: null };
    }
    if (!ipv4) {
      return { detected: null, source: null };
    }

    return cidrResult;
  } catch (err) {
    console.error(
      `[vpn] checkVpnIp failed: ${
        err instanceof Error ? err.message : String(err)
      }`
    );
    return { detected: null, source: null };
  }
}

/**
 * Local-list provider instance satisfying the vpn-detection category contract.
 * Wraps the Prompt-8 X4BNet CIDR + optional ASN logic without behavior change;
 * the mapping below is the only translation layer.
 */
export const localListVpnProvider: VpnDetector = {
  async detect(ip: string, asn?: string | null): Promise<VpnDetectionResult> {
    const result = await checkVpnIp(ip, asn ?? null);
    if (result.detected === true) {
      // Static known-range hits are high-confidence (1.0 CIDR / 0.9 ASN).
      return {
        isVpn: true,
        confidence: result.source === "cidr" ? 1.0 : 0.9,
        source: "local-list",
      };
    }
    return { isVpn: false, confidence: 0, source: "none" };
  },
};
