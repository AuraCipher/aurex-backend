/**
 * VPN-detection category contract.
 *
 * One shared interface every vpn-detection provider must satisfy. Callers
 * import `vpnDetector` from ../microservices — never a provider file directly.
 *
 * Hybrid: the category root checks the local CIDR list first (instant, free),
 * and only calls the ProxyCheck.io → Abstract API fallback chain when the list
 * misses — conserving free-tier quota and keeping the fast path network-free.
 */

export interface VpnDetectionResult {
  /** True when the IP is believed to be a VPN / proxy / datacenter host. */
  isVpn: boolean;
  /** 0..1 — provider-specific signal strength. Not consumed by risk scoring. */
  confidence: number;
  /** Which layer produced the verdict (or none when no signal / not configured). */
  source: "local-list" | "proxycheck" | "abstract-api" | "none";
}

export interface VpnDetector {
  /**
   * Detect VPN/proxy usage for an IP. The optional ASN is the GeoIP-ASN
   * secondary signal consumed by the local-list provider (CIDR takes
   * precedence); the API fallbacks ignore it. Never throws — every failure
   * degrades to `{ isVpn: false, confidence: 0, source: "none" }`.
   */
  detect(ip: string, asn?: string | null): Promise<VpnDetectionResult>;
}
