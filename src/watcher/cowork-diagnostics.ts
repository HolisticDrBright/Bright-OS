import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

/** No receipt bodies, paths, tokens, or raw errors are persisted. */
export const receiptFilename = /^\d{4}-\d\d-\d\d-\d{4} [a-z0-9_-]+\.md$/i;
const reasons = [
  "accepted", "not-regular-file", "not-stable", "too-large", "invalid-metadata",
  "format", "field", "timestamp", "sections", "schedule lookup",
  "unknown or ambiguous schedule", "brief path missing", "brief unavailable",
  "conflicting receipt", "receipt insert", "receipt readback", "path", "filesystem-or-unknown",
] as const;
export type ReceiptReason = (typeof reasons)[number];
export function safeReceiptReason(message: unknown, invalidMetadata = false): ReceiptReason {
  if (invalidMetadata) return "invalid-metadata";
  return typeof message === "string" && (reasons as readonly string[]).includes(message)
    ? message as ReceiptReason
    : "filesystem-or-unknown";
}
export type ReceiptObservation = { file: string; reason: ReceiptReason };

/** A bounded summary in the already verified receipt directory, not another receipt. */
export function receiptStatusEntries(entries: ReceiptObservation[]) {
  return entries.filter(x => receiptFilename.test(x.file))
    .map(x => ({ file: x.file, reason: safeReceiptReason(x.reason) }))
    .sort((a, b) => b.file.localeCompare(a.file))
    .slice(0, 128);
}

export async function writeReceiptStatus(dir: string, entries: ReceiptObservation[], now = new Date()) {
  const target = path.join(dir, "receipt-status.json");
  const payload = { version: 1, observed_at: now.toISOString(), entries: receiptStatusEntries(entries) };
  // Never follow a diagnostic-file symlink or replace a nonregular file.
  try {
    const stat = await fs.lstat(target);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 131072) throw Error("status target");
    const existing = JSON.parse(await fs.readFile(target, "utf8"));
    if (existing?.version === 1 && JSON.stringify(existing.entries) === JSON.stringify(payload.entries)) return;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  const tmp = path.join(dir, ".receipt-status-" + randomUUID() + ".tmp");
  try {
    await fs.writeFile(tmp, JSON.stringify(payload, null, 2) + "\n", { encoding: "utf8", flag: "wx" });
    await fs.rename(tmp, target);
  } finally {
    await fs.unlink(tmp).catch(() => {});
  }
}
