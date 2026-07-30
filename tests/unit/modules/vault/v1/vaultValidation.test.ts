import { describe, it, expect, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";

describe("modules/vault/v1/vaultValidation", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ body: {}, query: {}, params: {} });
    mockRes = createMockRes();
    mockNext = createMockNext();
  });

  describe("validateCreateVault", () => {
    it("passes with valid input", async () => {
      mockReq.body = { site_name: "Example", password: "secret123" };
      const { validateCreateVault } = await import("../../../../../src/modules/vault/v1/vaultValidation");
      validateCreateVault(mockReq, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalled();
    });

    it("fails when site_name is missing", async () => {
      mockReq.body = { password: "secret123" };
      const { validateCreateVault } = await import("../../../../../src/modules/vault/v1/vaultValidation");
      validateCreateVault(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it("fails when password is missing", async () => {
      mockReq.body = { site_name: "Example" };
      const { validateCreateVault } = await import("../../../../../src/modules/vault/v1/vaultValidation");
      validateCreateVault(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it("fails when site_name is empty", async () => {
      mockReq.body = { site_name: "", password: "secret123" };
      const { validateCreateVault } = await import("../../../../../src/modules/vault/v1/vaultValidation");
      validateCreateVault(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it("fails when confirm_password does not match password", async () => {
      mockReq.body = { site_name: "Example", password: "secret123", confirm_password: "different" };
      const { validateCreateVault } = await import("../../../../../src/modules/vault/v1/vaultValidation");
      validateCreateVault(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it("passes when confirm_password matches password", async () => {
      mockReq.body = { site_name: "Example", password: "secret123", confirm_password: "secret123" };
      const { validateCreateVault } = await import("../../../../../src/modules/vault/v1/vaultValidation");
      validateCreateVault(mockReq, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalled();
    });

    it("returns structured errors with field and message", async () => {
      mockReq.body = {};
      const { validateCreateVault } = await import("../../../../../src/modules/vault/v1/vaultValidation");
      validateCreateVault(mockReq, mockRes, mockNext);
      expect(mockRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ success: false, errors: expect.any(Array) })
      );
    });
  });

  describe("validateUpdateVault", () => {
    it("passes with partial update", async () => {
      mockReq.body = { site_name: "Updated Site" };
      const { validateUpdateVault } = await import("../../../../../src/modules/vault/v1/vaultValidation");
      validateUpdateVault(mockReq, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalled();
    });

    it("passes with empty body (all optional)", async () => {
      mockReq.body = {};
      const { validateUpdateVault } = await import("../../../../../src/modules/vault/v1/vaultValidation");
      validateUpdateVault(mockReq, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalled();
    });

    it("fails with site_name exceeding max length", async () => {
      mockReq.body = { site_name: "A".repeat(256) };
      const { validateUpdateVault } = await import("../../../../../src/modules/vault/v1/vaultValidation");
      validateUpdateVault(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it("fails with invalid email format", async () => {
      mockReq.body = { vault_email: "not-an-email" };
      const { validateUpdateVault } = await import("../../../../../src/modules/vault/v1/vaultValidation");
      validateUpdateVault(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });
  });

  describe("validateSearchVault", () => {
    it("passes with valid query", async () => {
      mockReq.query = { q: "example" };
      const { validateSearchVault } = await import("../../../../../src/modules/vault/v1/vaultValidation");
      validateSearchVault(mockReq, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalled();
    });

    it("fails when q is missing", async () => {
      mockReq.query = {};
      const { validateSearchVault } = await import("../../../../../src/modules/vault/v1/vaultValidation");
      validateSearchVault(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    it("fails when q is empty", async () => {
      mockReq.query = { q: "" };
      const { validateSearchVault } = await import("../../../../../src/modules/vault/v1/vaultValidation");
      validateSearchVault(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });
  });

  describe("validateVaultIdParam", () => {
    it("passes with numeric id", async () => {
      mockReq.params = { id: "42" };
      const { validateVaultIdParam } = await import("../../../../../src/modules/vault/v1/vaultValidation");
      validateVaultIdParam(mockReq, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalled();
    });

    it("fails with non-numeric id", async () => {
      mockReq.params = { id: "abc" };
      const { validateVaultIdParam } = await import("../../../../../src/modules/vault/v1/vaultValidation");
      validateVaultIdParam(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(400);
    });
  });

  describe("validateGetAllVault", () => {
    it("passes without query params", async () => {
      mockReq.query = {};
      const { validateGetAllVault } = await import("../../../../../src/modules/vault/v1/vaultValidation");
      validateGetAllVault(mockReq, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalled();
    });

    it("passes with valid vault_id", async () => {
      mockReq.query = { vault_id: "5" };
      const { validateGetAllVault } = await import("../../../../../src/modules/vault/v1/vaultValidation");
      validateGetAllVault(mockReq, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalled();
    });
  });
});
