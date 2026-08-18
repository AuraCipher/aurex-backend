/**
 * vpn-detection category root — hybrid detector.
 *
 * local-list first (instant, free, no network), IPQS fallback ONLY on a local
 * miss. The ipqs provider self-degrades when IPQS_API_KEY is absent, so the
 * whole category degrades to local-list-only without throwing or crashing.
 */

import { localListVpnProvider } from "./local-list/localListProvider";
import { ipqsVpnProvider } from "./ipqs/ipqsProvider";
import type { VpnDetector, VpnDetectionResult } from "./contract";

const detector: VpnDetector = {
  async detect(ip: string, asn?: string | null): Promise<VpnDetectionResult> {
    const local = await localListVpnProvider.detect(ip, asn ?? null);
    if (local.isVpn) {
      return local;
    }
    // Local miss → quota-conscious fallback (no-op when key absent).
    return ipqsVpnProvider.detect(ip);
  },
};

export const vpnDetector: VpnDetector = detector;