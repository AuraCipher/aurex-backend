import { describe, it, expect } from "vitest";
import {
  MODELS_CATALOG,
  findModelById,
} from "../../../../../src/modules/models/v1/modelsCatalog";

describe("modules/models/v1/modelsCatalog (file-driven)", () => {
  it("loaded entries from models_unified.json (>=11 models)", () => {
    expect(MODELS_CATALOG.length).toBeGreaterThanOrEqual(11);
  });

  it("contains the Aurex-curated key ids", () => {
    const ids = MODELS_CATALOG.map((m) => m.id);
    for (const key of [
      "gemma-3-270m-it",
      "qwen3-0.6b",
      "gemma3-1b-it",
      "gemma-4-e2b-it",
      "qwen25-15b-instruct",
      "phi-4-mini-instruct",
      "mobileactions-270m",
    ]) {
      expect(ids, `missing ${key}`).toContain(key);
    }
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
    expect(findModelById("qwen3-0.6b")?.gated).toBe(false);
    expect(findModelById("qwen25-15b-instruct")?.gated).toBe(false);
    expect(findModelById("phi-4-mini-instruct")?.gated).toBe(false);
    expect(findModelById("deepseek-r1-distill-qwen-15b")?.gated).toBe(false);
    expect(findModelById("gemma3-1b-it")?.gated).toBe(true);
    expect(findModelById("gemma-4-e2b-it")?.gated).toBe(true);
  });

  it("verified values survived the migration (qwen3-0.6b)", () => {
    const q = findModelById("qwen3-0.6b");
    expect(q?.sizeBytes).toBe(614236160);
    expect(q?.sha256).toBe(
      "555579ff2f4fd13379abe69c1c3ab5200f7338bc92471557f1d6614a6e5ab0b4"
    );
  });

  it("modelType mapping is correct per family (flutter_gemma contract)", () => {
    expect(findModelById("qwen3-0.6b")?.modelType).toBe("qwen3");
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

    const q = findModelById("qwen3-0.6b");
    expect(q?.capabilities).toContain("function_calling");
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
