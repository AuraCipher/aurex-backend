import { vi } from "vitest";

/**
 * Factory for hoisted bcryptjs mock module.
 * Returns mock functions that can be configured per-test.
 */
export function createBcryptModule() {
  return {
    mockHash: vi.fn().mockResolvedValue("$2a$12$hashedpasswordmockvalue"),
    mockCompare: vi.fn().mockResolvedValue(true),
  };
}
