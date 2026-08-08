import { describe, it, expect } from "vitest";

describe("database/migrations/036_recovery_tokens", () => {
  it("exports name, up, and down (mirrors the migration contract)", async () => {
    const migration = await import("../../../src/database/migrations/036_recovery_tokens");
    expect(migration.name).toBe("036_recovery_tokens");
    expect(typeof migration.up).toBe("function");
    expect(typeof migration.down).toBe("function");
  });
});