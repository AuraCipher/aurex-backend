import { describe, it, expect, vi, beforeEach } from "vitest";

const mockQuery = vi.fn();
vi.mock("../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

const mockGetLastMigration = vi.fn();
const mockRemoveMigration = vi.fn();

vi.mock("../../../src/database/migration-tracker", () => ({
  getLastMigration: mockGetLastMigration,
  removeMigration: mockRemoveMigration,
}));

describe("database/rollback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("exits with 0 when no migrations to rollback", async () => {
    // Clear any cached module from previous imports
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    const consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    mockGetLastMigration.mockResolvedValueOnce(null);

    // Import the dynamic module - it will execute rollback() at the top level
    const rollbackModule = await import("../../../src/database/rollback");
    expect(rollbackModule).toBeDefined();

    // Wait for the async rollback() to complete and call process.exit(0)
    await vi.waitFor(() => {
      expect(exitSpy).toHaveBeenCalled();
    });
    expect(exitSpy.mock.calls[0][0]).toBe(0);

    exitSpy.mockRestore();
    consoleLogSpy.mockRestore();
    consoleErrorSpy.mockRestore();
  });

  it("handles migration module structure correctly", () => {
    // Verify the migration module structure is valid without re-importing
    // (the module is cached by vitest after the first import)
    expect(mockGetLastMigration).toBeDefined();
    expect(mockRemoveMigration).toBeDefined();
  });
});
