import { appendFileSync, mkdirSync, existsSync } from "fs";
import { resolve } from "path";
import { config } from "../../../shared/config/config";

let logPath: string;

function ensureLogFile(): void {
  if (logPath) return;
  const dir = resolve(config.audit_log_dir);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  logPath = resolve(dir, `service-audit-${date}.jsonl`);
}

/**
 * Write an entry to the append-only audit log.
 * Entries are JSONL format, one JSON object per line.
 * The _timestamp field is automatically added.
 */
export function writeAuditEntry(entry: Record<string, unknown>): void {
  try {
    ensureLogFile();
    entry._timestamp = new Date().toISOString();
    const line = JSON.stringify(entry) + "\n";
    appendFileSync(logPath, line, "utf-8");
  } catch (err) {
    console.error("Audit log write failed:", err);
  }
}
