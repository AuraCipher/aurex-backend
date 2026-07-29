export interface CapabilityTokenPayload {
  iss: "aurex-backend";
  sub: string;        // Operation scope e.g. "notes:create"
  rid?: string;       // Resource ID
  uid: number;        // User ID
  exp: number;        // Expiry Unix timestamp
  jti: string;        // Nonce UUID (replay defense)
  tid: string;        // Trace ID (audit correlation)
}

export type OperationScope = string;
