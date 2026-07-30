import { describe, it, expect, vi, beforeEach } from "vitest";

const mockQuery = vi.fn();
vi.mock("../../../../../src/shared/db/pool", () => ({
  pool: { query: mockQuery, connect: vi.fn(), end: vi.fn() },
}));

const mockEncrypt = vi.fn();
vi.mock("../../../../../src/shared/encryption/encryption", () => ({
  encrypt: mockEncrypt,
  decrypt: vi.fn(),
}));

const mockBcryptHash = vi.fn();
vi.mock("bcryptjs", () => ({
  default: { hash: mockBcryptHash, compare: vi.fn(), genSalt: vi.fn() },
  hash: mockBcryptHash,
  compare: vi.fn(),
  genSalt: vi.fn(),
}));

describe("modules/vault/v1/vaultService", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe("createEntry", () => {
    it("creates an entry with encrypted password and bcrypt hash", async () => {
      mockEncrypt.mockReturnValueOnce("enc:plainpass");
      mockBcryptHash.mockResolvedValueOnce("$2a$10$hashed");
      const mockRow = { id: 1, user_id: 1, site_name: "Test", encrypted_password: "enc:plainpass" };
      mockQuery.mockResolvedValueOnce({ rows: [mockRow] });

      const { createEntry } = await import("../../../../../src/modules/vault/v1/vaultService");
      const result = await createEntry(1, { site_name: "Test", password: "plainpass" });

      expect(mockEncrypt).toHaveBeenCalledWith("plainpass");
      expect(mockBcryptHash).toHaveBeenCalledWith("plainpass", 10);
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining("INSERT INTO passwords"),
        expect.arrayContaining([1, "Test", "enc:plainpass"])
      );
      expect(result).toEqual(mockRow);
    });

    it("throws error on DB failure when pool query rejects", async () => {
      mockEncrypt.mockReturnValueOnce("enc:test");
      mockBcryptHash.mockResolvedValueOnce("$2a$10$hash");
      mockQuery.mockRejectedValueOnce(new Error("DB Error"));
      const { createEntry } = await import("../../../../../src/modules/vault/v1/vaultService");
      await expect(createEntry(1, { site_name: "Test", password: "secret" })).rejects.toThrow("DB Error");
    });
  });

  describe("getAllEntries", () => {
    it("returns all entries for user", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, site_name: "Test" }] });
      const { getAllEntries } = await import("../../../../../src/modules/vault/v1/vaultService");
      const result = await getAllEntries(1);
      expect(result).toHaveLength(1);
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining("SELECT id, site_name"),
        [1]
      );
    });

    it("filters by vault_id when provided", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      const { getAllEntries } = await import("../../../../../src/modules/vault/v1/vaultService");
      await getAllEntries(1, 3);
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining("AND vault_id = $2"),
        [1, 3]
      );
    });
  });

  describe("getEntryById", () => {
    it("returns entry by id and userId", async () => {
      const row = { id: 1, user_id: 1, site_name: "Test", encrypted_password: "enc:val" };
      mockQuery.mockResolvedValueOnce({ rows: [row] });
      const { getEntryById } = await import("../../../../../src/modules/vault/v1/vaultService");
      const result = await getEntryById(1, 1);
      expect(result).toEqual(row);
    });

    it("returns undefined when not found", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      const { getEntryById } = await import("../../../../../src/modules/vault/v1/vaultService");
      const result = await getEntryById(999, 1);
      expect(result).toBeUndefined();
    });
  });

  describe("updateEntry", () => {
    it("updates entry with dynamic SET clauses", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, site_name: "Updated" }] });
      const { updateEntry } = await import("../../../../../src/modules/vault/v1/vaultService");
      const result = await updateEntry(1, 1, { site_name: "Updated" });
      expect(result?.site_name).toBe("Updated");
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining("UPDATE passwords"),
        expect.arrayContaining(["Updated", 1, 1])
      );
    });

    it("re-encrypts password when updating", async () => {
      mockEncrypt.mockReturnValueOnce("enc:newpass");
      mockBcryptHash.mockResolvedValueOnce("$2a$10$newhash");
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, site_name: "Test" }] });
      const { updateEntry } = await import("../../../../../src/modules/vault/v1/vaultService");
      await updateEntry(1, 1, { password: "newpass" });
      expect(mockEncrypt).toHaveBeenCalledWith("newpass");
      expect(mockBcryptHash).toHaveBeenCalledWith("newpass", 10);
    });

    it("returns undefined when entry not found", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      const { updateEntry } = await import("../../../../../src/modules/vault/v1/vaultService");
      const result = await updateEntry(999, 1, { site_name: "Nope" });
      expect(result).toBeUndefined();
    });
  });

  describe("deleteEntry", () => {
    it("deletes entry and returns it", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, site_name: "Test" }] });
      const { deleteEntry } = await import("../../../../../src/modules/vault/v1/vaultService");
      const result = await deleteEntry(1, 1);
      expect(result?.id).toBe(1);
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining("DELETE FROM passwords"),
        [1, 1]
      );
    });

    it("returns undefined when entry does not exist", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      const { deleteEntry } = await import("../../../../../src/modules/vault/v1/vaultService");
      const result = await deleteEntry(999, 1);
      expect(result).toBeUndefined();
    });
  });

  describe("searchEntries", () => {
    it("searches entries by keyword with ILIKE", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 1, site_name: "Example" }] });
      const { searchEntries } = await import("../../../../../src/modules/vault/v1/vaultService");
      const result = await searchEntries(1, "example");
      expect(result).toHaveLength(1);
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining("ILIKE"),
        [1, "%example%"]
      );
    });

    it("filters by vault_id when provided", async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] });
      const { searchEntries } = await import("../../../../../src/modules/vault/v1/vaultService");
      await searchEntries(1, "test", 3);
      expect(mockQuery).toHaveBeenCalledWith(
        expect.stringContaining("vault_id = $3"),
        [1, "%test%", 3]
      );
    });
  });
});
