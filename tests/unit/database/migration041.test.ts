import { describe, it, expect } from "vitest";

describe("database/migrations/041_user_activity_log", () => {
  it("exports name, up, and down (mirrors the migration contract)", async () => {
    const migration = await import("../../../src/database/migrations/041_user_activity_log");
    expect(migration.name).toBe("041_user_activity_log");
    expect(typeof migration.up).toBe("function");
    expect(typeof migration.down).toBe("function");
  });
});
