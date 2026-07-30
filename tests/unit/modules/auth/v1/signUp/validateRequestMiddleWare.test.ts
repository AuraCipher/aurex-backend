import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../../fixtures/mock-express";

const mockValidationResult = vi.fn();

vi.mock("express-validator", () => ({
  validationResult: mockValidationResult,
}));

describe("modules/auth/v1/signUp/validateRequestMiddleWare", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq();
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("calls next() when no validation errors", async () => {
    mockValidationResult.mockReturnValue({ isEmpty: () => true });

    const { validateRequest } = await import("../../../../../../src/modules/auth/v1/signUp/validateRequestMiddleWare");
    validateRequest(mockReq, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalledWith();
  });

  it("returns 400 with errors array on validation failure", async () => {
    const mockErrors = [{ msg: "Email is invalid", param: "email" }];
    mockValidationResult.mockReturnValue({ isEmpty: () => false, array: () => mockErrors });

    const { validateRequest } = await import("../../../../../../src/modules/auth/v1/signUp/validateRequestMiddleWare");
    validateRequest(mockReq, mockRes, mockNext);

    expect(mockRes.status).toHaveBeenCalledWith(400);
    expect(mockRes.json).toHaveBeenCalledWith({ success: false, errors: mockErrors });
  });
});
