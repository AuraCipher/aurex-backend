import { constantTimeCompare } from "../../../shared/crypto/constantTimeCompare";

/**
 * Hardcoded default allowlist of legitimate capability-token scope prefixes,
 * grounded in Python's TOOL_SCOPE_MAP (tools/tool_executor.py). Overridable via
 * INTERNAL_TOKEN_SCOPE_ALLOWLIST. Anything not matching an allowed prefix is
 * rejected with 403 on POST /api/v1/internal/token.
 *
 * `chat:*`, `voice:*`, `dashboard:*` are included for forward clarity — they
 * are not currently minted by any tool but are legitimate service scopes, so
 * allowlisting them causes no harm and future-proofs the set.
 */
export const DEFAULT_SCOPE_ALLOWLIST: readonly string[] = [
  "vault:*",
  "vault-password:*",
  "vault:folders:*",
  "vault:categories:*",
  "notes:*",
  "app-control:*",
  "service:*",
  "chat:*",
  "voice:*",
  "dashboard:*",
];

/**
 * True when `requestedScope` is allowed by the configured allowlist.
 *
 * - `envAllowlist` non-empty → use it verbatim (from INTERNAL_TOKEN_SCOPE_ALLOWLIST).
 * - `envAllowlist` empty → fall back to the hardcoded DEFAULT_SCOPE_ALLOWLIST.
 *
 * A requested scope matches an allowed entry when the entry ends in `:*` and
 * the requested scope starts with the entry prefix (minus the `:*`), OR the
 * entry equals it exactly. Mirrors the wildcard semantics of `scopeMatches` in
 * serviceAuthService.ts.
 */
export function isAllowedScope(
  requestedScope: string,
  envAllowlist: readonly string[]
): boolean {
  const allowlist = envAllowlist.length > 0 ? envAllowlist : DEFAULT_SCOPE_ALLOWLIST;

  for (const allowed of allowlist) {
    // Strip a trailing ":*" so `vault:*` becomes the bare prefix `vault`.
    const base = allowed.endsWith(":*") ? allowed.slice(0, -2) : allowed;
    if (allowed.endsWith(":*")) {
      if (requestedScope.startsWith(base)) return true;
    } else if (constantTimeCompare(requestedScope, allowed)) {
      return true;
    }
  }
  return false;
}