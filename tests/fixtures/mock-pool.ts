import { vi } from "vitest";

/**
 * Creates a mock pg.Pool for use with vi.mock('../../src/shared/db/pool').
 * Each call returns fresh vi.fn() instances.
 */
export function createMockPool() {
  const mockQuery = vi.fn();
  const mockConnect = vi.fn();
  const mockEnd = vi.fn();

  return {
    pool: {
      query: mockQuery,
      connect: mockConnect,
      end: mockEnd,
    },
    mockQuery,
    mockConnect,
    mockEnd,
  };
}

/**
 * Default mock pool module export for vi.hoisted() usage.
 * Example:
 *   const { mockQuery } = vi.hoisted(() => ({
 *     mockQuery: vi.fn(),
 *     ...createPoolModule()
 *   }));
 *   vi.mock('../../src/shared/db/pool', () => ({ pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() } }));
 */
export function createPoolModule() {
  return {
    mockQuery: vi.fn(),
  };
}
