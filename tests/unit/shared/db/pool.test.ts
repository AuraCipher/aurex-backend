import { describe, it, expect, vi, beforeEach } from "vitest";

const mockQuery = vi.fn();
const mockConnect = vi.fn();
const mockEnd = vi.fn();
const mockPoolObj = { query: mockQuery, connect: mockConnect, end: mockEnd };
const mockPoolConstructor = vi.fn(() => mockPoolObj);

// Mock pg so that new Pool(...) inside pool.ts returns our mock pool object.
// This way testDatabaseConnection and closeDatabaseConnection both close over
// our mock pool rather than a real database connection.
vi.mock("pg", () => ({
  Pool: mockPoolConstructor,
  default: { Pool: mockPoolConstructor },
}));

describe("shared/db/pool", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("pool is an object with query, connect, end methods", async () => {
    const { pool } = await import("../../../../src/shared/db/pool");
    expect(pool).toBeDefined();
    expect(typeof pool.query).toBe("function");
    expect(typeof pool.connect).toBe("function");
    expect(typeof pool.end).toBe("function");
  });

  describe("testDatabaseConnection", () => {
    it("connects, runs SELECT NOW(), and releases client", async () => {
      const mockClient = {
        query: vi.fn().mockResolvedValue({ rows: [{ now: new Date() }] }),
        release: vi.fn(),
      };
      mockConnect.mockResolvedValue(mockClient);

      const { testDatabaseConnection } = await import(
        "../../../../src/shared/db/pool"
      );
      await testDatabaseConnection();

      expect(mockConnect).toHaveBeenCalledTimes(1);
      expect(mockClient.query).toHaveBeenCalledWith("SELECT NOW()");
      expect(mockClient.release).toHaveBeenCalledTimes(1);
    });

    it("throws on connection failure", async () => {
      const dbError = new Error("Connection refused");
      mockConnect.mockRejectedValue(dbError);

      const { testDatabaseConnection } = await import(
        "../../../../src/shared/db/pool"
      );
      await expect(testDatabaseConnection()).rejects.toThrow(
        "Connection refused"
      );
    });
  });

  describe("closeDatabaseConnection", () => {
    it("calls pool.end()", async () => {
      mockEnd.mockResolvedValue(undefined);

      const { closeDatabaseConnection } = await import(
        "../../../../src/shared/db/pool"
      );
      await closeDatabaseConnection();

      expect(mockEnd).toHaveBeenCalledTimes(1);
    });

    it("handles pool.end rejection gracefully", async () => {
      mockEnd.mockRejectedValue(new Error("End failed"));
      const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

      const { closeDatabaseConnection } = await import(
        "../../../../src/shared/db/pool"
      );
      await closeDatabaseConnection();

      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });
  });
});
