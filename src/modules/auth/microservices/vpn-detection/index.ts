/**
 * vpn-detection category root — hybrid detector.
 *
 * Chain per request: local-list first (instant, free, no network); on a local
 * miss → ProxyCheck.io (primary API fallback) → Abstract API (secondary) →
 * `none` degrade. Both API providers self-degrade when their key is absent
 * or their circuit breaker is hot, so the whole category never throws and
 * never blocks a login due to a third-party outage.
 */

import { localListVpnProvider } from "./local-list/localListProvider";
import { proxyCheckVpnProvider } from "./proxycheck/proxycheckProvider";
import { abstractApiVpnProvider } from "./abstract-api/abstractApiProvider";
import type { VpnDetector, VpnDetectionResult } from "./contract";

const detector: VpnDetector = {
  async detect(ip: string, asn?: string | null): Promise<VpnDetectionResult> {
    const local = await localListVpnProvider.detect(ip, asn ?? null);
    if (local.isVpn) {
      return local;
    }
    // Local miss → ProxyCheck.io primary (no-op when key absent / breaker hot).
    // A "proxycheck" source = the query succeeded (positive OR valid negative);
    // "none" = provider unavailable → fall through to Abstract API.
    const proxyCheck = await proxyCheckVpnProvider.detect(ip);
    if (proxyCheck.source === "proxycheck") {
      return proxyCheck;
    }
    // ProxyCheck unavailable → Abstract API secondary, then clean degrade.
    return abstractApiVpnProvider.detect(ip);
  },
};

export const vpnDetector: VpnDetector = detector;
