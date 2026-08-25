import { readFileSync } from "fs";
import path from "path";
import { config } from "../../../shared/config/config";

/**
 * Local-AI model catalog — loaded from the secured unified JSON file.
 *
 * SOURCE OF TRUTH: data/models/models_unified.json (copied from
 * edge-gallery/docs/models_unified.json + Aurex-curated additions). The file
 * lives OUTSIDE any static-serving path; clients can only reach these entries
 * through the JWT-authenticated /ai/models endpoints.
 *
 * Schema mapping happens here once at boot — the file keeps its
 * gallery-native shape so future re-syncs from upstream stay diff-friendly.
 */

interface RawModelEntry {
  id?: string;
  name?: string;
  displayName?: string;
  modelId: string;
  modelFile: string;
  description?: string;
  sizeInBytes?: number;
  sizeBytes?: number;
  commitHash?: string | null;
  sha256?: string | null;
  minDeviceMemoryInGb?: number;
  minDeviceMemoryGb?: number;
  tier?: "low" | "mid" | "high";
  gated?: boolean;
  capabilities?: string[];
  defaultConfig?: {
    topK?: number;
    topP?: number;
    temperature?: number;
    maxTokens?: number;
    maxContextLength?: number;
    accelerators?: string;
    visionAccelerator?: string;
  };
  modelType?:
    | "gemmaIt"
    | "gemma4"
    | "qwen"
    | "qwen3"
    | "phi"
    | "deepSeek"
    | "functionGemma";
}

export type ModelTier = "low" | "mid" | "high";

export interface ModelDefaultConfig {
  topK: number;
  topP: number;
  temperature: number;
  maxTokens: number;
}

export interface ModelCatalogEntry {
  id: string;
  displayName: string;
  modelId: string;
  fileName: string;
  commitHash: string | null;
  sizeBytes: number;
  sha256: string | null;
  minDeviceMemoryGb: number;
  tier: ModelTier;
  gated: boolean;
  capabilities: string[];
  defaultConfig: ModelDefaultConfig;
  /** flutter_gemma ModelType mapping used by LitertlmEngine. */
  modelType: string;
  description: string;
}

const catalogFilePath = (): string =>
  path.resolve(
    process.cwd(),
    config.model_catalog_file ?? "./data/models/models_unified.json"
  );

function loadRawEntries(): RawModelEntry[] {
  try {
    const parsed = JSON.parse(readFileSync(catalogFilePath(), "utf8")) as {
      models?: RawModelEntry[];
    };
    return Array.isArray(parsed.models) ? parsed.models : [];
  } catch (err) {
    // Fail LOUD but not fatal — endpoint returns an empty catalog with an
    // error log rather than crashing the whole backend at boot.
    console.error(
      `[models] failed to load catalog file ${catalogFilePath()}:`,
      err instanceof Error ? err.message : err
    );
    return [];
  }
}

function toEntry(raw: RawModelEntry): ModelCatalogEntry | null {
  const id = raw.id ?? raw.name?.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  if (!id || !raw.modelId || !raw.modelFile) return null;

  const sizeBytes =
    raw.sizeBytes ?? raw.sizeInBytes ?? 0;
  const minDeviceMemoryGb =
    raw.minDeviceMemoryGb ?? raw.minDeviceMemoryInGb ?? 6;

  const defaultConfig: ModelDefaultConfig = {
    topK: raw.defaultConfig?.topK ?? 64,
    topP: raw.defaultConfig?.topP ?? 0.95,
    temperature: raw.defaultConfig?.temperature ?? 1.0,
    maxTokens: raw.defaultConfig?.maxTokens ?? 1024,
  };

  return {
    id,
    displayName: raw.displayName ?? id,
    modelId: raw.modelId,
    fileName: raw.modelFile,
    commitHash: raw.commitHash ?? null,
    sizeBytes,
    sha256: raw.sha256 ?? null,
    minDeviceMemoryGb,
    tier: raw.tier ?? (minDeviceMemoryGb >= 8 ? "high" : minDeviceMemoryGb >= 6 ? "mid" : "low"),
    gated: raw.gated ?? true,
    capabilities: Array.isArray(raw.capabilities) ? raw.capabilities : [],
    defaultConfig,
    modelType: raw.modelType ?? "gemmaIt",
    description: raw.description ?? "",
  };
}

export const MODELS_CATALOG: readonly ModelCatalogEntry[] = loadRawEntries()
  .map(toEntry)
  .filter((e): e is ModelCatalogEntry => e !== null);

/** Find one entry by slug id. */
export const findModelById = (
  id: string
): ModelCatalogEntry | undefined => MODELS_CATALOG.find((m) => m.id === id);
