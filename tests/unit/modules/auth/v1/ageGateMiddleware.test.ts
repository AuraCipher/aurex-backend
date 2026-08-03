import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../../../fixtures/mock-express";

describe("modules/auth/v1/signUp/ageGateMiddleware", () => {
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockRes = createMockRes();
    mockNext = createMockNext();
  });

  afterEach(() => {
    vi.resetModules();
  });

  // DOBs expressed relative to today so the boundary never goes stale.
  function yearsAgo(years: number, monthsAgo: number, daysAgo: number): string {
    const d = new Date();
    d.setFullYear(d.getFullYear() - years, d.getMonth() - monthsAgo, d.getDate() - daysAgo);
    return d.toISOString().slice(0, 10);
  }

  it("rejects a 17-year-old with code underage (age gate is 18)", async () => {
    const { ageGate } = await import(
      "../../../../../src/modules/auth/v1/signUp/ageGateMiddleware"
    );
    const req: any = {
      body: { date_of_birth: yearsAgo(17, 0, 15) },
    };

    await ageGate(req, mockRes, mockNext);

    const error = mockNext.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
    expect(error.code).toBe("underage");
    expect(error.message).toContain("18");
  });

  it("accepts an 18-year-old (on their 18th birthday)", async () => {
    const { ageGate } = await import(
      "../../../../../src/modules/auth/v1/signUp/ageGateMiddleware"
    );
    const req: any = {
      body: { date_of_birth: yearsAgo(18, 0, 0) },
    };

    await ageGate(req, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalledWith();
  });

  it("passes when no date_of_birth is supplied (optional field)", async () => {
    const { ageGate } = await import(
      "../../../../../src/modules/auth/v1/signUp/ageGateMiddleware"
    );
    const req: any = { body: {} };

    await ageGate(req, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalledWith();
  });
});