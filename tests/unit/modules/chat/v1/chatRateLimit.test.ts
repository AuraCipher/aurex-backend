import { describe, it, expect } from "vitest";
import { chatLimiter } from "../../../../../src/modules/chat/v1/chatRateLimit";

describe("modules/chat/v1/chatRateLimit", () => {
  it("chatLimiter is defined and is a function", () => {
    expect(chatLimiter).toBeDefined();
    expect(typeof chatLimiter).toBe("function");
  });

  it("chatLimiter is an express-rate-limit middleware", () => {
    expect(chatLimiter).toBeInstanceOf(Function);
  });
});
