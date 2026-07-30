import { vi } from "vitest";
import { Request, Response, NextFunction } from "express";

/**
 * Creates a mock Express Request object with configurable properties.
 * All properties are set to sensible defaults that can be overridden.
 */
export function createMockReq(overrides: Partial<Request> = {}): any {
  return {
    userId: 1,
    traceId: "test-trace-id",
    tokenRid: undefined,
    headers: {
      authorization: "Bearer mock-jwt-token",
      "user-agent": "test-agent",
    },
    body: {},
    query: {},
    params: {},
    file: undefined,
    files: undefined,
    originalUrl: "/test",
    method: "GET",
    path: "/test",
    ip: "127.0.0.1",
    ...overrides,
  };
}

/**
 * Creates a mock Express Response object with chained status/json.
 * The json method captures the body so tests can assert on it.
 */
export function createMockRes(): any {
  const res: Record<string, any> = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  res.send = vi.fn().mockReturnValue(res);
  res.end = vi.fn().mockReturnValue(res);
  res.statusCode = 200;
  res.set = vi.fn().mockReturnValue(res);
  res.type = vi.fn().mockReturnValue(res);
  return res;
}

/**
 * Creates a mock NextFunction.
 */
export function createMockNext(): any {
  return vi.fn();
}
