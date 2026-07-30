import { describe, it, expect, vi, beforeEach } from "vitest";

const mockQuery = vi.fn();
const mockPool = { query: mockQuery };

describe("database/migration-tracker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("createMigrationTable creates the migrations table", async () => {
    mockQuery.mockResolvedValueOnce(undefined);
    const { createMigrationTable } = await import("../../../src/database/migration-tracker");
    await createMigrationTable(mockPool as any);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("CREATE TABLE IF NOT EXISTS migrations")
    );
  });

  it("isMigrationExecuted returns true when migration exists", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ name: "001_test" }] });
    const { isMigrationExecuted } = await import("../../../src/database/migration-tracker");
    const result = await isMigrationExecuted(mockPool as any, "001_test");
    expect(result).toBe(true);
    expect(mockQuery).toHaveBeenCalledWith(
      "SELECT * FROM migrations WHERE name = $1",
      ["001_test"]
    );
  });

  it("isMigrationExecuted returns false when not found", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    const { isMigrationExecuted } = await import("../../../src/database/migration-tracker");
    const result = await isMigrationExecuted(mockPool as any, "nonexistent");
    expect(result).toBe(false);
  });

  it("recordMigration inserts a record", async () => {
    mockQuery.mockResolvedValueOnce(undefined);
    const { recordMigration } = await import("../../../src/database/migration-tracker");
    await recordMigration(mockPool as any, "001_test");
    expect(mockQuery).toHaveBeenCalledWith(
      "INSERT INTO migrations (name) VALUES ($1)",
      ["001_test"]
    );
  });

  it("removeMigration deletes a record", async () => {
    mockQuery.mockResolvedValueOnce(undefined);
    const { removeMigration } = await import("../../../src/database/migration-tracker");
    await removeMigration(mockPool as any, "001_test");
    expect(mockQuery).toHaveBeenCalledWith(
      "DELETE FROM migrations WHERE name = $1",
      ["001_test"]
    );
  });

  it("getLastMigration returns latest name", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ name: "003_final" }] });
    const { getLastMigration } = await import("../../../src/database/migration-tracker");
    const result = await getLastMigration(mockPool as any);
    expect(result).toBe("003_final");
  });

  it("getLastMigration returns null when no migrations", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    const { getLastMigration } = await import("../../../src/database/migration-tracker");
    const result = await getLastMigration(mockPool as any);
    expect(result).toBeNull();
  });
});
