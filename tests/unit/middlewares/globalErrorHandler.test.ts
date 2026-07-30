import { describe, it, expect, vi, beforeEach } from "vitest";
import { createMockReq, createMockRes, createMockNext } from "../../fixtures/mock-express";

// Import the default export
import globalErrorHandler from "../../../src/middlewares/globalErrorHandler";

describe("middlewares/globalErrorHandler", () => {
  let mockReq: any;
  let mockRes: any;
  let mockNext: any;

  beforeEach(() => {
    mockReq = createMockReq({ method: "GET", path: "/test" });
    mockRes = createMockRes();
    mockNext = createMockNext();
    vi.clearAllMocks();
  });

  it("returns HttpError status code and message", () => {
    const err: any = new Error("Not Found");
    err.statusCode = 404;

    globalErrorHandler(err, mockReq, mockRes, mockNext);

    expect(mockRes.status).toHaveBeenCalledWith(404);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Not Found" })
    );
  });

  it("returns 500 for errors without statusCode", () => {
    const err = new Error("Something broke");

    globalErrorHandler(err, mockReq, mockRes, mockNext);

    expect(mockRes.status).toHaveBeenCalledWith(500);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Something broke" })
    );
  });

  it("includes errorStack in non-production mode (development/test)", () => {
    const err: any = new Error("Test error");
    err.statusCode = 400;

    globalErrorHandler(err, mockReq, mockRes, mockNext);

    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({
        errorStack: expect.any(String),
      })
    );
  });

  it("logs error to console", () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const err: any = new Error("Logged error");
    err.statusCode = 500;

    globalErrorHandler(err, mockReq, mockRes, mockNext);

    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it("handles error with only message and no stack", () => {
    const err: any = { message: "Plain object error" };

    globalErrorHandler(err, mockReq, mockRes, mockNext);

    expect(mockRes.status).toHaveBeenCalledWith(500);
    expect(mockRes.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Plain object error" })
    );
  });
});
