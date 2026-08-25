import { describe, it, expect } from "vitest";
import {
  MODELS_CATALOG,
  findModelById,
} from "../../../../../src/modules/models/v1/modelsCatalog";

describe("modules/models/v1/modelsCatalog", () => {
  describe("catalog shape", () => {
    it("contains exactly the 4 launch models", () => {
      expect(MODELS_CATALOG.map((m) => m.id)).toEqual([
        "gemma-3-270m-it",
        "qwen3-0.6b",
        "gemma3-1b-it",
        "gemma-4-e2b-it",
      ]);
    });

    it("has unique ids", () => {
      const ids = MODELS_CATALOG.map((m) => m.id);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it("every entry has non-empty identity fields", () => {
      for (const m of MODELS_CATALOG) {
        expect(m.id.length).toBeGreaterThan(0);
        expect(m.displayName.length).toBeGreaterThan(0);
        expect(m.modelId).toMatch(/^[^/]+\/[^/]+$/); // HF org/repo shape
        expect(m.fileName.endsWith(".litertlm")).toBe(true);
        expect(m.description.length).toBeGreaterThan(10);
      }
    });

    it("every entry has a positive size and sane defaultConfig", () => {
      for (const m of MODELS_CATALOG) {
        expect(m.sizeBytes).toBeGreaterThan(0);
        expect(m.defaultConfig.topK).toBeGreaterThan(0);
        expect(m.defaultConfig.topP).toBeGreaterThan(0);
        expect(m.defaultConfig.topP).toBeLessThanOrEqual(1);
        expect(m.defaultConfig.maxTokens).toBeGreaterThanOrEqual(1024);
      }
    });

    it("commitHash is present exactly when expected (audit-pinned repos)", () => {
      // Verified live against HF on 2026-08-25 (00_audit_report.md §2).
      expect(
        findModelById("gemma3-1b-it")?.commitHash
      ).toBe("42d538a932e8d5b12e6b3b455f5572560bd60b2c");
      expect(
        findModelById("gemma-4-e2b-it")?.commitHash
      ).toBe("6e5c4f1e395deb959c494953478fa5cec4b8008f");
      // These two are not yet pinned — null is allowed but explicit.
      expect(findModelById("qwen3-0.6b")?.commitHash).toBeNull();
      expect(findModelById("gemma-3-270m-it")?.commitHash).toBeNull();
    });

    it("sizes match live-verified values from audit doc §2", () => {
      expect(findModelById("gemma3-1b-it")?.sizeBytes).toBe(584_417_280);
      expect(findModelById("gemma-4-e2b-it")?.sizeBytes).toBe(2_588_147_712);
      expect(findModelById("qwen3-0.6b")?.sizeBytes).toBe(586_000_000);
      expect(findModelById("gemma-3-270m-it")?.sizeBytes).toBe(300_000_000);
    });
  });

  describe("gating + tiers", () => {
    it("marks only Qwen3 as ungated (matches live HF check)", () => {
      const gated = Object.fromEntries(
        MODELS_CATALOG.map((m) => [m.id, m.gated])
      );
      expect(gated).toEqual({
        "gemma-3-270m-it": true,
        "qwen3-0.6b": false,
        "gemma3-1b-it": true,
        "gemma-4-e2b-it": true,
      });
    });

    it("tiers ascend with size and min RAM gates are ordered", () => {
      const byId = Object.fromEntries(MODELS_CATALOG.map((m) => [m.id, m]));
      expect(byId["gemma-3-270m-it"].tier).toBe("low");
      expect(byId["qwen3-0.6b"].tier).toBe("mid");
      expect(byId["gemma3-1b-it"].tier).toBe("mid");
      expect(byId["gemma-4-e2b-it"].tier).toBe("high");

      expect(byId["gemma-3-270m-it"].minDeviceMemoryGb).toBeLessThanOrEqual(
        byId["qwen3-0.6b"].minDeviceMemoryGb
      );
      expect(byId["gemma3-1b-it"].minDeviceMemoryGb).toBeLessThanOrEqual(
        byId["gemma-4-e2b-it"].minDeviceMemoryGb
      );
    });
  });

  describe("flutter_gemma modelType mapping", () => {
    it("maps each family to the correct ModelType", () => {
      const byId = Object.fromEntries(MODELS_CATALOG.map((m) => [m.id, m]));
      expect(byId["gemma-3-270m-it"].modelType).toBe("gemmaIt");
      expect(byId["gemma3-1b-it"].modelType).toBe("gemmaIt");
      expect(byId["qwen3-0.6b"].modelType).toBe("qwen3");
      expect(byId["gemma-4-e2b-it"].modelType).toBe("gemma4");
    });
  });

  describe("findModelById", () => {
    it("returns an entry on a known id", () => {
      const found = findModelById("gemma-4-e2b-it");
      expect(found).toBeDefined();
      expect(found?.displayName).toBe("Gemma 4 E2B IT");
    });

    it("returns undefined on an unknown id", () => {
      expect(findModelById("nonexistent")).toBeUndefined();
      expect(findModelById("")).toBeUndefined();
    });
  });
});
