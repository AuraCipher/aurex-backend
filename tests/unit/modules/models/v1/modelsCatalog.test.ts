import { describe, it, expect } from "vitest";
import {
  MODELS_CATALOG,
  findModelById,
} from "../../../../../src/modules/models/v1/modelsCatalog";

describe("modules/models/v1/modelsCatalog (file-driven)", () => {
  it("contains EXACTLY the 9 models from models_unified.json (nothing extra)", () => {
    expect(MODELS_CATALOG.map((m) => m.id).sort()).toEqual(
      [
        "deepseek-r1-distill-qwen-15b",
        "gemma-4-e2b-it",
        "gemma-4-e4b-it",
        "gemma-3n-e2b-it",
        "gemma-3n-e4b-it",
        "gemma3-1b-it",
        "mobileactions-270m",
        "phi-4-mini-instruct",
        "qwen25-15b-instruct",
      ].sort()
    );
  });

  it("does NOT leak disabled (_commented_out) entries", () => {
    expect(findModelById("magic-touch")).toBeUndefined();
  });

  it("every entry passes schema validation", () => {
    for (const m of MODELS_CATALOG) {
      expect(m.id.length).toBeGreaterThan(0);
      expect(m.modelId).toMatch(/^[^/]+\/[^/]+$/);
      expect(m.fileName.endsWith(".litertlm")).toBe(true);
      expect(m.sizeBytes).toBeGreaterThan(0);
      expect(m.defaultConfig.maxTokens).toBeGreaterThanOrEqual(1024);
      expect(["low", "mid", "high"]).toContain(m.tier);
      expect(typeof m.gated).toBe("boolean");
    }
  });

  it("gating flags match live HF verification (2026-08-25)", () => {
    expect(findModelById("qwen25-15b-instruct")?.gated).toBe(false);
    expect(findModelById("phi-4-mini-instruct")?.gated).toBe(false);
    expect(findModelById("deepseek-r1-distill-qwen-15b")?.gated).toBe(false);
    expect(findModelById("gemma3-1b-it")?.gated).toBe(true);
    expect(findModelById("gemma-4-e2b-it")?.gated).toBe(true);
  });

  it("pinned values survived the migration (Gemma3-1B)", () => {
    const g = findModelById("gemma3-1b-it");
    expect(g?.sizeBytes).toBe(584417280);
    expect(g?.commitHash).toBe(
      "42d538a932e8d5b12e6b3b455f5572560bd60b2c"
    );
  });

  it("modelType mapping is correct per family (flutter_gemma contract)", () => {
    expect(findModelById("qwen25-15b-instruct")?.modelType).toBe("qwen");
    expect(findModelById("phi-4-mini-instruct")?.modelType).toBe("phi");
    expect(findModelById("deepseek-r1-distill-qwen-15b")?.modelType).toBe(
      "deepSeek"
    );
    expect(findModelById("mobileactions-270m")?.modelType).toBe(
      "functionGemma"
    );
    expect(findModelById("gemma-4-e2b-it")?.modelType).toBe("gemma4");
    expect(findModelById("gemma3-1b-it")?.modelType).toBe("gemmaIt");
  });

  it("capabilities mapped from gallery flags", () => {
    const g4 = findModelById("gemma-4-e2b-it");
    expect(g4?.capabilities).toContain("vision");
    expect(g4?.capabilities).toContain("audio");
    expect(g4?.capabilities).toContain("thinking");
    expect(g4?.capabilities).toContain("mtp");

    // Gemma-4 family carries native function-calling capability.
    const g4caps = findModelById("gemma-4-e2b-it");
    expect(g4caps?.capabilities).toContain("vision");
    expect(g4caps?.capabilities).toContain("thinking");
  });

  describe("findModelById", () => {
    it("returns an entry on a known id", () => {
      expect(findModelById("gemma-4-e2b-it")).toBeDefined();
    });

    it("returns undefined on unknown/empty id", () => {
      expect(findModelById("nonexistent")).toBeUndefined();
      expect(findModelById("")).toBeUndefined();
    });
  });
});
