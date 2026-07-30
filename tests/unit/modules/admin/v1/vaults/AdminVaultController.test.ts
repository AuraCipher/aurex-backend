import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../../../tests/fixtures/mock-express";

const mockGetAllVaultsData = vi.fn();
const mockGetVaultMetadata = vi.fn();

vi.mock("../../../../../../src/modules/admin/v1/vaults/AdminVaultService", () => ({
  getAllVaultsData: mockGetAllVaultsData,
  getVaultMetadata: mockGetVaultMetadata,
}));

describe("modules/admin/v1/vaults/AdminVaultController", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ query: {} });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("getAllVaultsData returns data", async () => {
    mockGetAllVaultsData.mockResolvedValueOnce({ vaults: [], passwords: [] });
    const controller = await import("../../../../../../src/modules/admin/v1/vaults/AdminVaultController");
    await controller.getAllVaultsData(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: "success" })
    );
  });

  it("getVaultAnalytics returns metadata", async () => {
    mockGetVaultMetadata.mockResolvedValueOnce({ total: 50, folders: [], categories: [] });
    const controller = await import("../../../../../../src/modules/admin/v1/vaults/AdminVaultController");
    await controller.getVaultAnalytics(mockReq, mockRes, mockNext);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: "success" })
    );
  });
});
