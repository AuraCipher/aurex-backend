import { vi } from "vitest";

export const JWT_TEST_SECRET = "test-jwt-secret-for-testing-only";

/**
 * Helper: creates a mock JWT token string for testing.
 * In tests, the actual jwt.verify mock should decode this.
 */
export function createMockToken(payload: Record<string, unknown> = { id: 1 }): string {
  // Return a base64-encoded mock token for testing purposes only
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify({ ...payload, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url");
  const signature = Buffer.from("mock-signature").toString("base64url");
  return `${header}.${body}.${signature}`;
}

/**
 * Factory for hoisted jwt mock module.
 * Returns the mock functions so they can be referenced in vi.mock() factory.
 */
export function createJwtModule() {
  return {
    mockSign: vi.fn(() => "mock-jwt-token"),
    mockVerify: vi.fn((token: string) => {
      // Default: decode the token payload
      try {
        const parts = token.split(".");
        if (parts.length !== 3) throw new Error("Invalid token");
        const payload = JSON.parse(Buffer.from(parts[1]!, "base64url").toString());
        return payload;
      } catch {
        throw new Error("Invalid token");
      }
    }),
  };
}
