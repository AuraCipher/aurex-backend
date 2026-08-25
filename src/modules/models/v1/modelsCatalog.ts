/**
 * Local-AI model catalog — server-side source of truth.
 *
 * Consumed by the Flutter app's local_ai feature (prompt 04 wiring) and by the
 * authenticated download proxy (prompt 02). Field names intentionally mirror
 * edge-gallery/docs/models_unified.json so future litertlm entries can be
 * copied over without remapping.
 *
 * Sizes/commit hashes verified live against the HuggingFace API on 2026-08-25
 * (see offline/prompts/00_audit_report.md §2). Do not hand-edit values without
 * re-verifying against HF.
 */

export type ModelTier = "low" | "mid" | "high";

export interface ModelDefaultConfig {
  topK: number;
  topP: number;
  temperature: number;
  maxTokens: number;
}

export interface ModelCatalogEntry {
  /** Slug id used in URLs — stable forever once shipped. */
  id: string;
  displayName: string;
  /** HuggingFace repo id, e.g. "litert-community/Qwen3-0.6B". */
  modelId: string;
  fileName: string;
  /** HF revision pin; null only when upstream has no meaningful commit pin. */
  commitHash: string | null;
  sizeBytes: number;
  /** Filled after first successful cache + verify in prompt 02. */
  sha256: string | null;
  minDeviceMemoryGb: number;
  tier: ModelTier;
  gated: boolean;
  capabilities: string[];
  defaultConfig: ModelDefaultConfig;
  /** flutter_gemma ModelType mapping used by LitertlmEngine. */
  modelType: "gemmaIt" | "qwen3" | "gemma4";
  description: string;
}

export const MODELS_CATALOG: readonly ModelCatalogEntry[] = [
  {
    id: "gemma-3-270m-it",
    displayName: "Gemma 3 270M IT",
    modelId: "litert-community/gemma-3-270m-it",
    fileName: "gemma3-270m-it-q8.litertlm",
    commitHash: null,
    sizeBytes: 300_000_000,
    sha256: null,
    minDeviceMemoryGb: 3,
    tier: "low",
    gated: true,
    capabilities: ["function_calling"],
    defaultConfig: { topK: 64, topP: 0.95, temperature: 0.7, maxTokens: 1024 },
    modelType: "gemmaIt",
    description:
      "Compact Gemma 3 270M instruction model. Small enough for low-RAM devices; same family as the larger Gemma models.",
  },
  {
    id: "qwen3-0.6b",
    displayName: "Qwen3 0.6B",
    modelId: "litert-community/Qwen3-0.6B",
    fileName: "Qwen3-0.6B.litertlm",
    commitHash: null,
    sizeBytes: 614_236_160,
    sha256: "555579ff2f4fd13379abe69c1c3ab5200f7338bc92471557f1d6614a6e5ab0b4",
    minDeviceMemoryGb: 4,
    tier: "mid",
    gated: false,
    capabilities: ["function_calling", "thinking"],
    defaultConfig: { topK: 20, topP: 0.8, temperature: 0.7, maxTokens: 4096 },
    modelType: "qwen3",
    description:
      "Qwen3 0.6B instruct model with function calling and thinking mode. Openly downloadable — no gating.",
  },
  {
    id: "gemma3-1b-it",
    displayName: "Gemma 3 1B IT",
    modelId: "litert-community/Gemma3-1B-IT",
    fileName: "gemma3-1b-it-int4.litertlm",
    commitHash: "42d538a932e8d5b12e6b3b455f5572560bd60b2c",
    sizeBytes: 584_417_280,
    sha256: null,
    minDeviceMemoryGb: 6,
    tier: "mid",
    gated: true,
    capabilities: [],
    defaultConfig: { topK: 64, topP: 0.95, temperature: 1.0, maxTokens: 1024 },
    modelType: "gemmaIt",
    description:
      "A variant of google/Gemma-3-1B-IT with 4-bit quantization ready for on-device deployment using LiteRT-LM.",
  },
  {
    id: "gemma-4-e2b-it",
    displayName: "Gemma 4 E2B IT",
    modelId: "litert-community/gemma-4-E2B-it-litert-lm",
    fileName: "gemma-4-E2B-it.litertlm",
    commitHash: "6e5c4f1e395deb959c494953478fa5cec4b8008f",
    sizeBytes: 2_588_147_712,
    sha256: null,
    minDeviceMemoryGb: 8,
    tier: "high",
    gated: true,
    capabilities: ["vision", "audio", "thinking", "function_calling", "mtp"],
    defaultConfig: {
      topK: 64,
      topP: 0.95,
      temperature: 1.0,
      maxTokens: 4000,
    },
    modelType: "gemma4",
    description:
      "A variant of Gemma 4 E2B ready for on-device deployment using LiteRT-LM. Multimodal input (text, vision, audio) with up to 32K context length.",
  },
] as const;

/** Find one entry by slug id. */
export const findModelById = (
  id: string
): ModelCatalogEntry | undefined => MODELS_CATALOG.find((m) => m.id === id);
