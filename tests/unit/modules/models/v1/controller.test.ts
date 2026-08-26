import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";

const mockBase = "http://test-host:9000";

vi.mock("../../../../../src/shared/config/config", () => ({
  config: {
    backend_public_base_url: mockBase,
    model_catalog_file: "./data/models/models_unified.json",
  },
}));

describe("modules/models/v1/controller", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ userId: 1, params: {} });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  describe("listModels", () => {
    it("responds 200 with success envelope and all catalog entries", async () => {
      const { listModels } = await import(
        "../../../../../src/modules/models/v1/controller"
      );
      listModels(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(200);
      const body = mockRes.json.mock.calls[0][0];
      expect(body.success).toBe(true);
      expect(body.data.length).toBeGreaterThanOrEqual(9);
    });

    it("builds absolute downloadUrl from config base for every entry", async () => {
      const { listModels } = await import(
        "../../../../../src/modules/models/v1/controller"
      );
      listModels(mockReq, mockRes, mockNext);
      const body = mockRes.json.mock.calls[0][0];
      for (const entry of body.data) {
        expect(entry.downloadUrl).toBe(
          `${mockBase}/api/v1/ai/models/${entry.id}/download`
        );
      }
    });

    it("forwards errors to next() on unexpected failure", async () => {
      // Re-import module with listModels reading from a poisoned catalog.
      vi.resetModules();
      vi.doMock("../../../../../src/modules/models/v1/modelsCatalog", () => ({
        MODELS_CATALOG: null,
        findModelById: () => undefined,
      }));
      vi.doMock("../../../../../src/shared/config/config", () => ({
        config: {
          backend_public_base_url: mockBase,
          model_catalog_file: "./data/models/models_unified.json",
        },
      }));
      const { listModels: brokenList } = await import(
        "../../../../../src/modules/models/v1/controller"
      );
      brokenList(mockReq, mockRes, mockNext);
      expect(mockNext).toHaveBeenCalled();
      vi.resetModules();
      vi.doUnmock("../../../../../src/modules/models/v1/modelsCatalog");
    });
  });

  describe("getModelById", () => {
    it("returns 200 + the matching entry on a known id", async () => {
      const { getModelById } = await import(
        "../../../../../src/modules/models/v1/controller"
      );
      mockReq.params = { id: "phi-4-mini-instruct" };
      getModelById(mockReq, mockRes, mockNext);
      expect(mockRes.status).toHaveBeenCalledWith(200);
      const body = mockRes.json.mock.calls[0][0];
      expect(body.success).toBe(true);
      expect(body.data.id).toBe("phi-4-mini-instruct");
      expect(body.data.downloadUrl).toBe(
        `${mockBase}/api/v1/ai/models/phi-4-mini-instruct/download`
      );
    });

    it("calls next with 404 NotFoundError on unknown id", async () => {
      const { getModelById } = await import(
        "../../../../../src/modules/models/v1/controller"
      );
      mockReq.params = { id: "nonexistent" };
      getModelById(mockReq, mockRes, mockNext);
      expect(mockRes.status).not.toHaveBeenCalled();
      expect(mockNext).toHaveBeenCalledTimes(1);
      const err = mockNext.mock.calls[0][0];
      expect(err.status).toBe(404);
      expect(err.message).toContain("nonexistent");
    });

    it("rejects empty id with 400", async () => {
      const { getModelById } = await import(
        "../../../../../src/modules/models/v1/controller"
      );
      mockReq.params = { id: "" };
      getModelById(mockReq, mockRes, mockNext);
      const err = mockNext.mock.calls[0][0];
      expect(err.status).toBe(400);
    });

    it("rejects oversized id with 400 (abuse guard)", async () => {
      const { getModelById } = await import(
        "../../../../../src/modules/models/v1/controller"
      );
      mockReq.params = { id: "a".repeat(129) };
      getModelById(mockReq, mockRes, mockNext);
      const err = mockNext.mock.calls[0][0];
      expect(err.status).toBe(400);
    });
  });
});
