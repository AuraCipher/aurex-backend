import { vi } from "vitest";

/**
 * Creates a mock for global.fetch.
 * Returns a configurable response for testing AI service proxying.
 */
export function createMockFetch(responseOverrides?: {
  ok?: boolean;
  status?: number;
  jsonBody?: Record<string, unknown>;
  textBody?: string;
}) {
  const defaults = {
    ok: true,
    status: 200,
    jsonBody: { response: "AI response", model: "llama-3.3-70b", provider: "groq", tool_used: null },
    textBody: "",
  };

  const config = { ...defaults, ...responseOverrides };

  return vi.fn().mockResolvedValue({
    ok: config.ok,
    status: config.status,
    json: vi.fn().mockResolvedValue(config.jsonBody),
    text: vi.fn().mockResolvedValue(config.textBody || JSON.stringify(config.jsonBody)),
  });
}

/**
 * Creates an AbortError-like object for testing timeout scenarios.
 */
export function createAbortError(): Error {
  const error = new Error("The operation was aborted");
  error.name = "AbortError";
  return error;
}
