import { createHash } from "crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync } from "fs";
import path from "path";
import { config } from "../../../shared/config/config";
import type { ModelCatalogEntry } from "./modelsCatalog";

/**
 * Disk-cache + integrity layer for the model download proxy (prompt 02).
 *
 * Cache layout under MODEL_CACHE_DIR:
 *   <fileName>              final artifact
 *   <fileName>.part         in-flight download temp (atomic-renamed on success)
 *   <fileName>.meta.json    sidecar {sizeBytes, sha256, downloadedAt}
 *
 * Catalog sha256 values are null until first verified download, so the sidecar
 * is the day-one source of truth: a cached file is valid when its byte size
 * matches the sidecar AND its sha256 matches the sidecar hash.
 */

const STALE_PART_MS = 24 * 60 * 60 * 1000;

export const cacheDir = (): string => path.resolve(config.model_cache_dir);

export const ensureCacheDir = (): void => {
  const dir = cacheDir();
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
};

export const finalPath = (fileName: string): string =>
  path.join(cacheDir(), fileName);
export const partPath = (fileName: string): string =>
  `${finalPath(fileName)}.part`;
export const metaPath = (fileName: string): string =>
  `${finalPath(fileName)}.meta.json`;

export interface CachedFileMeta {
  sizeBytes: number;
  sha256: string | null;
  downloadedAt: string;
}

export const readCachedMeta = (
  entry: ModelCatalogEntry
): CachedFileMeta | null => {
  try {
    if (!existsSync(metaPath(entry.fileName))) return null;
    const parsed = JSON.parse(
      readFileSync(metaPath(entry.fileName), "utf8")
    ) as CachedFileMeta;
    return parsed;
  } catch {
    return null;
  }
};

/**
 * True when the cached file exists and passes size + sha256 verification.
 * ALWAYS re-hashes the file (streamed) so silent same-size corruption is
 * detected — this runs once per served download, not per byte, and downloads
 * are rare (per-user daily cap), so the ~seconds of CPU is the right trade
 * for never serving a corrupt model.
 * Expected hash = catalog pin when present, otherwise the sidecar hash that
 * was computed while the bytes were being cached.
 */
export const isCacheValid = async (
  entry: ModelCatalogEntry
): Promise<boolean> => {
  const fp = finalPath(entry.fileName);
  if (!existsSync(fp)) return false;

  const stat = statSync(fp);
  const meta = readCachedMeta(entry);
  if (!meta) return false;
  if (stat.size !== meta.sizeBytes) return false;

  const expectedSha = entry.sha256 ?? meta.sha256;
  if (!expectedSha) return false;

  const actualSha = await hashFile(fp);
  return actualSha === expectedSha;
};

/**
 * Verifies an already-downloaded file by re-hashing it. Used to fill catalog
 * hashes later and by tests; NOT on the hot serving path.
 */
export const hashFile = async (filePath: string): Promise<string> => {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });
};

/**
 * Removes orphaned .part temp files older than 24h. Called once at module init
 * so crashed/interrupted downloads don't accumulate forever. Never throws.
 */
export const sweepStaleParts = (): void => {
  try {
    ensureCacheDir();
    const dir = cacheDir();
    const now = Date.now();
    for (const name of readdirSync(dir)) {
      if (!name.endsWith(".part")) continue;
      const full = path.join(dir, name);
      try {
        if (now - statSync(full).mtimeMs > STALE_PART_MS) {
          unlinkSync(full);
        }
      } catch {
        // Individual file errors (raced deletion etc.) are non-fatal.
      }
    }
  } catch {
    // Cache dir unavailable at boot is non-fatal; created lazily later.
  }
};

/**
 * Builds the upstream HF resolve URL for an entry. Uses the pinned commit when
 * available, otherwise the moving main branch.
 */
export const upstreamUrlFor = (entry: ModelCatalogEntry): string => {
  const ref = entry.commitHash ?? "main";
  return `https://huggingface.co/${entry.modelId}/resolve/${ref}/${entry.fileName}`;
};

export const openWriteStream = createWriteStream;
