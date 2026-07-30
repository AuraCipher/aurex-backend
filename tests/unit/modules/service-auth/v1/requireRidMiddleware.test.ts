import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";

describe("modules/service-auth/v1/requireRidMiddleware", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ tokenRid: undefined });
    mockRes = createMockRes();
    mockNext = createMockNext();
  });

  it("calls next() when tokenRid is undefined (no rid scoping)", async () => {
    const { requireRid } = await import("../../../../../src/modules/service-auth/v1/requireRidMiddleware");
    requireRid((req: any) => req.params.id)(mockReq, mockRes, mockNext);
    expect(mockNext).toHaveBeenCalledWith();
  });

  it("calls next() when tokenRid matches extracted id", async () => {
    mockReq.tokenRid = "42";
    mockReq.params.id = "42";
    const { requireRid } = await import("../../../../../src/modules/service-auth/v1/requireRidMiddleware");
    requireRid((req: any) => req.params.id)(mockReq, mockRes, mockNext);
    expect(mockNext).toHaveBeenCalledWith();
  });

  it("returns 403 when tokenRid mismatches", async () => {
    mockReq.tokenRid = "42";
    mockReq.params.id = "99";
    const { requireRid } = await import("../../../../../src/modules/service-auth/v1/requireRidMiddleware");
    requireRid((req: any) => req.params.id)(mockReq, mockRes, mockNext);
    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(403);
    expect(error.message).toContain("Resource ID mismatch");
  });

  it("handles extractFn returning request param", async () => {
    mockReq.tokenRid = "7";
    mockReq.params.foo = "7";
    const { requireRid } = await import("../../../../../src/modules/service-auth/v1/requireRidMiddleware");
    requireRid((req: any) => req.params.foo)(mockReq, mockRes, mockNext);
    expect(mockNext).toHaveBeenCalledWith();
  });
});
