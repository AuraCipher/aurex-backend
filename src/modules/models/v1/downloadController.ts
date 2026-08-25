import { createHash } from "crypto";
import { createReadStream, existsSync, renameSync, statSync, unlinkSync, writeFileSync } from "fs";

import type { Request, Response, NextFunction } from "express";
import createHttpError from "http-errors";
import { config } from "../../../shared/config/config";
import { findModelById } from "./modelsCatalog";
import {
  ensureCacheDir,
  finalPath,
  isCacheValid,
  metaPath,
  openWriteStream,
  partPath,
  readCachedMeta,
  sweepStaleParts,
  upstreamUrlFor,
} from "./downloadService";

// One-time boot sweep of crashed downloads' temp files.
sweepStaleParts();

/** Per-user concurrent stream cap — express-rate-limit caps requests/day but
 * not simultaneous bandwidth. Max 2 active streams per account. */
const MAX_CONCURRENT_PER_USER = 2;
const activeStreams = new Map<number, number>();

const acquireSlot = (userId: number): boolean => {
  const cur = activeStreams.get(userId) ?? 0;
  if (cur >= MAX_CONCURRENT_PER_USER) return false;
  activeStreams.set(userId, cur + 1);
  return true;
};
const releaseSlot = (userId: number): void => {
  const cur = activeStreams.get(userId) ?? 0;
  if (cur <= 1) activeStreams.delete(userId);
  else activeStreams.set(userId, cur - 1);
};

/** Parses a single-range `bytes=start-end` header; null when absent/malformed
 * or multi-range (multi-range unsupported → caller falls back to full 200). */
interface ByteRange {
  start: number;
  end: number | null;
}
const parseRange = (header: string | undefined): ByteRange | null => {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const rawStart = match[1] ?? "";
  const rawEnd = match[2] ?? "";
  if (rawStart === "" && rawEnd === "") return null;
  if (rawStart === "") {
    // suffix range bytes=-N → last N bytes; resolve against size at serve time.
    const n = parseInt(rawEnd, 10);
    if (Number.isNaN(n) || n <= 0) return null;
    return { start: -n, end: null };
  }
  const start = parseInt(rawStart, 10);
  if (Number.isNaN(start)) return null;
  const end = rawEnd === "" ? null : parseInt(rawEnd, 10);
  if (end !== null && Number.isNaN(end)) return null;
  return { start, end };
};

const applyBaseHeaders = (
  res: Response,
  fileName: string,
  sizeBytes: number
): void => {
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", "application/octet-stream");
  res.setHeader("Content-Length", String(sizeBytes));
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${fileName.replace(/"/g, "")}"`
  );
};

// ── HEAD /ai/models/:id/download ──────────────────────────────

export const headModelDownload = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  try {
    const entry = findModelById(String(req.params.id ?? ""));
    if (!entry) throw createHttpError(404, `Unknown model id`);

    ensureCacheDir();
    const fp = finalPath(entry.fileName);
    const sizeBytes =
      existsSync(fp) ? statSync(fp).size : entry.sizeBytes;
    applyBaseHeaders(res, entry.fileName, sizeBytes);
    res.status(200).end();
  } catch (error) {
    next(error);
  }
};

// ── GET /ai/models/:id/download ───────────────────────────────

export const downloadModel = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  let userId: number | null = null;
  try {
    const entry = findModelById(String(req.params.id ?? ""));
    if (!entry) throw createHttpError(404, `Unknown model id`);
    ensureCacheDir();

    userId = typeof req.userId === "number" ? req.userId : null;
    const range = parseRange(req.headers.range);

    // ── Cache HIT ────────────────────────────────────────────
    if (await isCacheValid(entry)) {
      const fp = finalPath(entry.fileName);
      const total = statSync(fp).size;
      applyBaseHeaders(res, entry.fileName, total);

      if (!range) {
        res.status(200);
        createReadStream(fp)
          .on("error", () => res.destroy())
          .pipe(res);
        return;
      }
      const { start, end } = range;
      const sliceStart =
        start < 0 ? Math.max(0, total + start) : Math.min(start, total - 1);
      const sliceEnd =
        end === null || end >= total ? total - 1 : Math.min(end, total - 1);
      if (sliceStart > sliceEnd) {
        res.removeHeader("Content-Length");
        res.setHeader("Content-Range", `bytes */${total}`);
        res.status(416).end();
        return;
      }
      res.status(206);
      res.setHeader(
        "Content-Range",
        `bytes ${sliceStart}-${sliceEnd}/${total}`
      );
      res.setHeader(
        "Content-Length",
        String(sliceEnd - sliceStart + 1)
      );
      createReadStream(fp, { start: sliceStart, end: sliceEnd })
        .on("error", () => res.destroy())
        .pipe(res);
      return;
    }

    // ── Cache MISS ───────────────────────────────────────────
    const upstreamHeaders: Record<string, string> = {};
    if (range) upstreamHeaders["Range"] = range.start < 0 ? `bytes=${range.start}` : `bytes=${range.start}-${range.end ?? ""}`;
    if (entry.gated) {
      if (!config.hf_token) {
        throw createHttpError(
          502,
          "Upstream authentication failed",
          { code: "upstream_auth_missing" }
        );
      }
      upstreamHeaders["Authorization"] = `Bearer ${config.hf_token}`;
    }

    const controller = new AbortController();
    const upstream = await fetch(upstreamUrlFor(entry), {
      headers: upstreamHeaders,
      signal: controller.signal,
      redirect: "follow",
    });

    if (!upstream.ok || !upstream.body) {
      controller.abort();
      if (upstream.status === 401 || upstream.status === 403) {
        console.error(
          `[models] upstream auth failed for ${entry.id}: HF ${upstream.status}`
        );
        throw createHttpError(502, "Upstream authentication failed", {
          code: "upstream_auth_failed",
        });
      }
      console.error(
        `[models] upstream fetch failed for ${entry.id}: HTTP ${upstream.status}`
      );
      throw createHttpError(502, "Upstream fetch failed");
    }

    const webStream = upstream.body;
    const contentLengthHeader = upstream.headers.get("content-length");
    const upstreamTotal =
      contentLengthHeader !== null ? parseInt(contentLengthHeader, 10) : null;

    /** Waits for the client socket to drain when res.write returns false.
     * Bails out early if the connection dies while waiting. */
    const waitForDrain = (): Promise<void> =>
      new Promise((resolve) => {
        if (res.destroyed || res.writableEnded) return resolve();
        res.once("drain", resolve);
        res.once("close", resolve);
      });

    // Miss + client Range → passthrough only (never cache partial tails).
    // Consumed via async iteration so an abort surfaces INSIDE our try/catch —
    // Readable.fromWeb lets undici's AbortError escape as an unhandled
    // rejection that crashes the process (observed live, prompt 02).
    if (range) {
      applyBaseHeaders(res, entry.fileName, upstreamTotal ?? entry.sizeBytes);
      if (contentLengthHeader) res.setHeader("Content-Length", contentLengthHeader);
      const cr = upstream.headers.get("content-range");
      if (cr) res.setHeader("Content-Range", cr);
      res.status(upstream.status === 206 ? 206 : 200);

      try {
        for await (const chunk of webStream as AsyncIterable<Uint8Array>) {
          if (res.destroyed) break;
          if (!res.write(chunk as Buffer)) await waitForDrain();
        }
        res.end();
      } catch {
        // Client vanished or upstream aborted mid-passthrough — expected.
        res.destroy();
      }
      return;
    }

    // Full miss → acquire concurrency slot, tee to .part while streaming.
    if (userId === null || !acquireSlot(userId)) {
      throw createHttpError(
        503,
        "Too many concurrent downloads. Please wait for your other download to finish."
      );
    }

    const pp = partPath(entry.fileName);
    try {
      unlinkSync(pp);
    } catch {
      /* no stale part */
    }
    const fileWrite = openWriteStream(pp);
    const hash = createHash("sha256");

    // Client disconnected mid-stream: stop everything, discard the partial
    // cache file. Every call here is failure-tolerant — throwing inside a
    // close handler takes down the process (observed live, prompt 02).
    let clientAborted = false;
    res.on("close", () => {
      try {
        if (!res.writableEnded) {
          clientAborted = true;
          controller.abort();
          try {
            unlinkSync(pp);
          } catch {
            /* already gone */
          }
        }
      } catch {
        /* teardown races are expected; nothing actionable */
      } finally {
        if (userId !== null) releaseSlot(userId);
      }
    });

    applyBaseHeaders(res, entry.fileName, upstreamTotal ?? entry.sizeBytes);
    res.status(200);

    let streamedCleanly = true;
    try {
      for await (const chunk of webStream as AsyncIterable<Uint8Array>) {
        if (clientAborted || res.destroyed) break;
        hash.update(chunk as Buffer);
        if (!res.write(chunk as Buffer)) await waitForDrain();
        if (clientAborted || res.destroyed) break;
        if (!(fileWrite as unknown as { write(b: Buffer): boolean }).write(chunk as Buffer)) {
          await new Promise<void>((resolve) => {
            fileWrite.once("drain", resolve);
            fileWrite.once("error", resolve);
          });
        }
      }
    } catch {
      // Upstream failure or abort mid-stream — partial data is discarded below.
      streamedCleanly = false;
    }

    if (clientAborted || !streamedCleanly) {
      fileWrite.destroy();
      if (!res.writableEnded) res.destroy();
      try {
        unlinkSync(pp);
      } catch {
        /* already gone */
      }
      return;
    }

    // Client got everything. Close the file, then verify + promote atomically.
    await new Promise<void>((resolve) => fileWrite.end(resolve));
    if (userId !== null) releaseSlot(userId);

    const sha = hash.digest("hex");
    const expectedSha = entry.sha256;
    if (expectedSha && expectedSha !== sha) {
      console.error(
        `[models] sha256 mismatch for ${entry.id} — expected ${expectedSha}, got ${sha}; discarding`
      );
      try {
        unlinkSync(pp);
      } catch {
        /* ignore */
      }
      return;
    }
    try {
      const actualSize = statSync(pp).size;
      writeFileSync(
        metaPath(entry.fileName),
        JSON.stringify(
          {
            sizeBytes: actualSize,
            sha256: sha,
            downloadedAt: new Date().toISOString(),
          },
          null,
          2
        )
      );
      // Atomic promote: final may already exist from a raced request.
      const fpFinal = finalPath(entry.fileName);
      if (existsSync(fpFinal)) {
        unlinkSync(pp);
      } else {
        renameSync(pp, fpFinal);
      }
      console.log(
        `[models] cached ${entry.id} (${actualSize} bytes, sha256 ${sha.slice(0, 12)}…)`
      );
    } catch (err) {
      console.error(`[models] cache finalize error for ${entry.id}:`, err);
    }
  } catch (error) {
    if (userId !== null) releaseSlot(userId);
    next(error);
  }
};
