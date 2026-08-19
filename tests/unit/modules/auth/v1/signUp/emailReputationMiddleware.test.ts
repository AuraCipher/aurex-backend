import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import { emailReputationCheck } from "../../../../../../src/modules/auth/v1/signUp/emailReputationMiddleware";
import { emailReputation } from "../../../../../../src/modules/auth/microservices";

vi.mock("../../../../../../src/modules/auth/microservices", () => ({
  emailReputation: { check: vi.fn() },
}));

const mockCheck = vi.mocked(emailReputation.check);

function run(
  body: Record<string, unknown>
): Promise<{ error: unknown; nextCalled: boolean }> {
  const req = { body } as Request;
  let nextCalled = false;
  const next = vi.fn((err?: unknown) => {
    if (!err) nextCalled = true;
  }) as unknown as NextFunction;
  return emailReputationCheck(req, {} as Response, next).then(() => ({
    error: next.mock.calls[0]?.[0] ?? null,
    nextCalled,
  }));
}

describe("modules/auth/v1/signUp (emailReputationCheck middleware)", () => {
  beforeEach(() => {
    mockCheck.mockReset();
  });

  it("blocks a disposable email with the legacy code + message", async () => {
    mockCheck.mockResolvedValue({ isDisposable: true, isValid: false, deliverabilityScore: null, source: "deep-validator" });
    const { error, nextCalled } = await run({ email: "asdf@mailinator.com" });
    expect(nextCalled).toBe(false);
    expect(createHttpError.isHttpError(error)).toBe(true);
    expect((error as createHttpError.HttpError).code).toBe("disposable_email");
    expect((error as createHttpError.HttpError).statusCode).toBe(400);
  });

  it("blocks an unverifiable email with code invalid_email", async () => {
    mockCheck.mockResolvedValue({ isDisposable: false, isValid: false, deliverabilityScore: 0.0, source: "abstract" });
    const { error, nextCalled } = await run({ email: "nobody@example.com" });
    expect(nextCalled).toBe(false);
    expect((error as createHttpError.HttpError).code).toBe("invalid_email");
  });

  it("passes a valid email", async () => {
    mockCheck.mockResolvedValue({ isDisposable: false, isValid: true, deliverabilityScore: null, source: "deep-validator" });
    const { error, nextCalled } = await run({ email: "asdf@gmail.com" });
    expect(nextCalled).toBe(true);
    expect(error).toBeNull();
  });

  it("passes when no email in body (session-only call)", async () => {
    const { nextCalled } = await run({});
    expect(nextCalled).toBe(true);
    expect(mockCheck).not.toHaveBeenCalled();
  });

  it("fail-open when the provider throws", async () => {
    mockCheck.mockRejectedValue(new Error("unexpected"));
    const { error, nextCalled } = await run({ email: "asdf@gmail.com" });
    expect(nextCalled).toBe(true);
    expect(error).toBeNull();
  });
});