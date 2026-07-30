import { describe, it, expect, vi, beforeEach } from "vitest";

const mockExistsSync = vi.fn();
const mockMkdirSync = vi.fn();
const mockAppendFileSync = vi.fn();

vi.mock("fs", () => {
  const mocked = {
    existsSync: mockExistsSync,
    mkdirSync: mockMkdirSync,
    appendFileSync: mockAppendFileSync,
    default: {
      existsSync: mockExistsSync,
      mkdirSync: mockMkdirSync,
      appendFileSync: mockAppendFileSync,
    },
  };
  return mocked;
});

describe("modules/service-auth/v1/auditService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Run first so logPath is not yet cached from a previous test
  it("creates log directory if missing", async () => {
    mockExistsSync.mockReturnValue(false);

    const { writeAuditEntry } = await import("../../../../../src/modules/service-auth/v1/auditService");
    writeAuditEntry({ operation: "test" });

    expect(mockMkdirSync).toHaveBeenCalledWith(expect.any(String), { recursive: true });
  });

  it("writeAuditEntry appends JSONL to log file", async () => {
    mockExistsSync.mockReturnValue(true);

    const { writeAuditEntry } = await import("../../../../../src/modules/service-auth/v1/auditService");
    writeAuditEntry({ trace_id: "abc", operation: "test" });

    expect(mockAppendFileSync).toHaveBeenCalledTimes(1);
    const line = mockAppendFileSync.mock.calls[0][1] as string;
    expect(line.endsWith("\n")).toBe(true);
    const parsed = JSON.parse(line.trim());
    expect(parsed.trace_id).toBe("abc");
    expect(parsed.operation).toBe("test");
    expect(parsed._timestamp).toBeDefined();
  });

  it("handles fs errors gracefully without throwing", async () => {
    mockExistsSync.mockReturnValue(true);
    mockAppendFileSync.mockImplementationOnce(() => { throw new Error("Disk full"); });
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { writeAuditEntry } = await import("../../../../../src/modules/service-auth/v1/auditService");
    expect(() => writeAuditEntry({ operation: "test" })).not.toThrow();
    expect(consoleSpy).toHaveBeenCalled();

    consoleSpy.mockRestore();
  });

  it("adds _timestamp with ISO string format", async () => {
    mockExistsSync.mockReturnValue(true);

    const { writeAuditEntry } = await import("../../../../../src/modules/service-auth/v1/auditService");
    writeAuditEntry({ operation: "test" });

    const line = mockAppendFileSync.mock.calls[0][1] as string;
    const parsed = JSON.parse(line.trim());
    expect(parsed._timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});
