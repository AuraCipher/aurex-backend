import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

type DeepResult = {
  validators: {
    regex?: { valid?: boolean };
    typo?: { valid?: boolean; reason?: string };
    disposable?: { valid?: boolean; reason?: string };
    mx?: { valid?: boolean; reason?: string };
  };
};

const mockValidate = vi.fn<(opts: Record<string, unknown>) => Promise<DeepResult>>();

vi.doMock("deep-email-validator", () => ({
  validate: mockValidate,
}));

const loadProvider = () =>
  import(
    "../../../../../../../src/modules/auth/microservices/email-reputation/deep-validator/deepEmailValidatorProvider"
  );

describe("modules/auth/microservices/email-reputation/deep-validator (Deep Email Validator provider)", () => {
  beforeEach(() => {
    vi.resetModules();
    mockValidate.mockReset();
    process.env.EMAIL_REPUTATION_ENABLE_SMTP = "";
  });

  afterEach(() => {
    delete process.env.EMAIL_REPUTATION_ENABLE_SMTP;
  });

  it("calls validate with SMTP disabled by default", async () => {
    const { deepEmailValidatorProvider } = await loadProvider();
    mockValidate.mockResolvedValue({
      validators: { regex: { valid: true }, typo: { valid: true }, disposable: { valid: true }, mx: { valid: true } },
    });
    await deepEmailValidatorProvider.check("asdf@gmail.com");
    const opts = mockValidate.mock.calls[0]![0] as Record<string, unknown>;
    expect(opts.email).toBe("asdf@gmail.com");
    expect(opts.validateSMTP).toBe(false);
    expect(opts.validateRegex).toBe(true);
    expect(opts.validateMx).toBe(true);
    expect(opts.validateTypo).toBe(true);
    expect(opts.validateDisposable).toBe(true);
  });

  it("honours EMAIL_REPUTATION_ENABLE_SMTP=true", async () => {
    process.env.EMAIL_REPUTATION_ENABLE_SMTP = "true";
    const { deepEmailValidatorProvider } = await loadProvider();
    mockValidate.mockResolvedValue({
      validators: { regex: { valid: true }, typo: { valid: true }, disposable: { valid: true }, mx: { valid: true } },
    });
    await deepEmailValidatorProvider.check("asdf@gmail.com");
    expect((mockValidate.mock.calls[0]![0] as Record<string, unknown>).validateSMTP).toBe(true);
  });

  it("maps a disposable hit", async () => {
    const { deepEmailValidatorProvider } = await loadProvider();
    mockValidate.mockResolvedValue({
      validators: {
        regex: { valid: true },
        typo: { valid: true },
        disposable: { valid: false, reason: "disposable" },
        mx: { valid: false },
      },
    });
    const verdict = await deepEmailValidatorProvider.check("asdf@mailinator.com");
    expect(verdict).toEqual({ isDisposable: true, regexValid: true, mxValid: false, typoClean: true });
  });

  it("maps regex invalid", async () => {
    const { deepEmailValidatorProvider } = await loadProvider();
    mockValidate.mockResolvedValue({
      validators: { regex: { valid: false }, typo: { valid: true }, disposable: { valid: true }, mx: { valid: false } },
    });
    const verdict = await deepEmailValidatorProvider.check("nope");
    expect(verdict).toEqual({ isDisposable: false, regexValid: false, mxValid: false, typoClean: true });
  });

  it("maps typo flagged (valid false)", async () => {
    const { deepEmailValidatorProvider } = await loadProvider();
    mockValidate.mockResolvedValue({
      validators: {
        regex: { valid: true },
        typo: { valid: false, reason: "Likely typo" },
        disposable: { valid: true },
        mx: { valid: true },
      },
    });
    const verdict = await deepEmailValidatorProvider.check("user@gmaill.com");
    expect(verdict).toEqual({ isDisposable: false, regexValid: true, mxValid: true, typoClean: false });
  });

  it("returns null (inconclusive) when validate throws", async () => {
    const { deepEmailValidatorProvider } = await loadProvider();
    mockValidate.mockRejectedValue(new Error("boom"));
    expect(await deepEmailValidatorProvider.check("asdf@gmail.com")).toBeNull();
  });

  it("returns null (inconclusive) on timeout", async () => {
    vi.useFakeTimers();
    try {
      const { deepEmailValidatorProvider } = await loadProvider();
      mockValidate.mockImplementation(
        () => new Promise<DeepResult>(() => undefined)
      );
      const pending = deepEmailValidatorProvider.check("asdf@gmail.com");
      await vi.advanceTimersByTimeAsync(1500);
      expect(await pending).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});