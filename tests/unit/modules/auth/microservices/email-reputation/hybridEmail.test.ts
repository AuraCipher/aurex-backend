import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockDeepCheck = vi.fn();
const mockAbstractCheck = vi.fn();
const mockIsDisposableEmail = vi.fn();

vi.doMock(
  "../../../../../../src/modules/auth/microservices/email-reputation/deep-validator/deepEmailValidatorProvider",
  () => ({ deepEmailValidatorProvider: { check: mockDeepCheck } })
);
vi.doMock(
  "../../../../../../src/modules/auth/microservices/email-reputation/abstract/abstractEmailProvider",
  () => ({ abstractEmailProvider: { check: mockAbstractCheck } })
);
vi.doMock("../../../../../shared/config/disposableEmailDomains", () => ({
  isDisposableEmail: mockIsDisposableEmail,
}));

const loadHybrid = () =>
  import(
    "../../../../../../src/modules/auth/microservices/email-reputation"
  );

describe("modules/auth/microservices/email-reputation (hybrid)", () => {
  beforeEach(() => {
    vi.resetModules();
    mockDeepCheck.mockReset();
    mockAbstractCheck.mockReset();
    mockIsDisposableEmail.mockReset();
  });

  afterEach(() => {});

  it("conclusive disposable (deep) → block verdict, Abstract NOT called", async () => {
    mockDeepCheck.mockResolvedValue({ isDisposable: true, regexValid: true, mxValid: false, typoClean: true });
    const { emailReputation } = await loadHybrid();
    expect(await emailReputation.check("asdf@mailinator.com")).toEqual({
      isDisposable: true,
      isValid: false,
      deliverabilityScore: null,
      source: "deep-validator",
    });
    expect(mockAbstractCheck).not.toHaveBeenCalled();
  });

  it("conclusive regex-invalid → block verdict, Abstract NOT called", async () => {
    mockDeepCheck.mockResolvedValue({ isDisposable: false, regexValid: false, mxValid: false, typoClean: true });
    const { emailReputation } = await loadHybrid();
    expect(await emailReputation.check("nope")).toEqual({
      isDisposable: false,
      isValid: false,
      deliverabilityScore: null,
      source: "deep-validator",
    });
    expect(mockAbstractCheck).not.toHaveBeenCalled();
  });

  it("conclusive pass (MX present + typo clean) → pass, Abstract NOT called", async () => {
    mockDeepCheck.mockResolvedValue({ isDisposable: false, regexValid: true, mxValid: true, typoClean: true });
    const { emailReputation } = await loadHybrid();
    expect(await emailReputation.check("asdf@gmail.com")).toEqual({
      isDisposable: false,
      isValid: true,
      deliverabilityScore: null,
      source: "deep-validator",
    });
    expect(mockAbstractCheck).not.toHaveBeenCalled();
  });

  it("inconclusive (MX missing) → Abstract decides", async () => {
    mockDeepCheck.mockResolvedValue({ isDisposable: false, regexValid: true, mxValid: false, typoClean: true });
    mockAbstractCheck.mockResolvedValue({
      isDisposable: false,
      isValid: true,
      deliverabilityScore: 0.65,
      source: "abstract",
    });
    const { emailReputation } = await loadHybrid();
    expect(await emailReputation.check("x@zzzznonexistent99887766.com")).toEqual({
      isDisposable: false,
      isValid: true,
      deliverabilityScore: 0.65,
      source: "abstract",
    });
    expect(mockDeepCheck).toHaveBeenCalledTimes(1);
    expect(mockAbstractCheck).toHaveBeenCalledTimes(1);
  });

  it("inconclusive (typo flagged) → Abstract decides", async () => {
    mockDeepCheck.mockResolvedValue({ isDisposable: false, regexValid: true, mxValid: true, typoClean: false });
    mockAbstractCheck.mockResolvedValue({
      isDisposable: false,
      isValid: false,
      deliverabilityScore: 0.1,
      source: "abstract",
    });
    const { emailReputation } = await loadHybrid();
    const result = await emailReputation.check("user@gmaill.com");
    expect(result).toEqual({ isDisposable: false, isValid: false, deliverabilityScore: 0.1, source: "abstract" });
  });

  it("deep threw (null) + no Abstract → domain-list-only tier reproduces legacy behavior", async () => {
    mockDeepCheck.mockResolvedValue(null);
    mockAbstractCheck.mockResolvedValue({
      isDisposable: false,
      isValid: true,
      deliverabilityScore: null,
      source: "none",
    });
    mockIsDisposableEmail.mockReturnValue(true);
    const { emailReputation } = await loadHybrid();
    expect(await emailReputation.check("asdf@mailinator.com")).toEqual({
      isDisposable: true,
      isValid: true,
      deliverabilityScore: null,
      source: "domain-list-only",
    });
  });

  it("Abstract undeliverable → invalid verdict", async () => {
    mockDeepCheck.mockResolvedValue({ isDisposable: false, regexValid: true, mxValid: false, typoClean: true });
    mockAbstractCheck.mockResolvedValue({
      isDisposable: false,
      isValid: false,
      deliverabilityScore: 0.0,
      source: "abstract",
    });
    const { emailReputation } = await loadHybrid();
    const result = await emailReputation.check("nobody@example.com");
    expect(result.isValid).toBe(false);
    expect(result.source).toBe("abstract");
  });
});