import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Pool } from "pg";

describe("database/migrations/038_username_case_insensitive_unique", () => {
  let clientQuery: ReturnType<typeof vi.fn>;
  let release: ReturnType<typeof vi.fn>;
  let pool: Pool;

  beforeEach(() => {
    clientQuery = vi.fn().mockResolvedValue({ rows: [], rowCount: 0 });
    release = vi.fn();
    pool = { connect: vi.fn().mockResolvedValue({ query: clientQuery, release }) } as unknown as Pool;
  });

  /** All statements the migration issued, whitespace-normalized. */
  const statements = (): string[] =>
    clientQuery.mock.calls.map((c) => String(c[0]).replace(/\s+/g, " ").trim());

  it("exports name, up, and down (mirrors the migration contract)", async () => {
    const migration = await import(
      "../../../src/database/migrations/038_username_case_insensitive_unique"
    );
    expect(migration.name).toBe("038_username_case_insensitive_unique");
    expect(typeof migration.up).toBe("function");
    expect(typeof migration.down).toBe("function");
  });

  it("is registered in the migration runner after 037", async () => {
    const source = await import("node:fs/promises").then((fs) =>
      fs.readFile(new URL("../../../src/database/migrate.ts", import.meta.url), "utf8")
    );
    expect(source).toContain("038_username_case_insensitive_unique");
    expect(source.indexOf("migration038")).toBeGreaterThan(source.indexOf("migration037"));
  });

  it("creates a UNIQUE functional index on LOWER(username) with IF NOT EXISTS", async () => {
    const migration = await import(
      "../../../src/database/migrations/038_username_case_insensitive_unique"
    );
    await migration.up(pool);

    const sql = statements();
    expect(sql).toContain("BEGIN");
    expect(sql).toContain("COMMIT");
    expect(
      sql.some(
        (s) =>
          s.includes("CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_key") &&
          s.includes("ON users (LOWER(username))")
      )
    ).toBe(true);
  });

  it("adds a NON-unique functional index for the registration_sessions reservation lookup", async () => {
    const migration = await import(
      "../../../src/database/migrations/038_username_case_insensitive_unique"
    );
    await migration.up(pool);

    const reservationIndex = statements().find((s) =>
      s.includes("registration_sessions_username_lower_idx")
    );
    expect(reservationIndex).toBeDefined();
    expect(reservationIndex).toContain("CREATE INDEX IF NOT EXISTS");
    expect(reservationIndex).not.toContain("UNIQUE");
  });

  it("rolls back and rethrows when a statement fails (e.g. a pre-existing case collision)", async () => {
    clientQuery.mockImplementation((sql: string) => {
      if (String(sql).includes("users_username_lower_key")) {
        return Promise.reject(new Error("could not create unique index"));
      }
      return Promise.resolve({ rows: [], rowCount: 0 });
    });

    const migration = await import(
      "../../../src/database/migrations/038_username_case_insensitive_unique"
    );
    await expect(migration.up(pool)).rejects.toThrow("could not create unique index");
    expect(statements()).toContain("ROLLBACK");
    expect(release).toHaveBeenCalled();
  });

  it("down drops both indexes", async () => {
    const migration = await import(
      "../../../src/database/migrations/038_username_case_insensitive_unique"
    );
    await migration.down(pool);

    const sql = statements();
    expect(sql.some((s) => s.includes("DROP INDEX IF EXISTS users_username_lower_key"))).toBe(true);
    expect(
      sql.some((s) => s.includes("DROP INDEX IF EXISTS registration_sessions_username_lower_idx"))
    ).toBe(true);
  });
});
