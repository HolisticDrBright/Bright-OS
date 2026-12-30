import { it, expect } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { receiptFilename, safeReceiptReason, receiptStatusEntries, writeReceiptStatus } from "../src/watcher/cowork-diagnostics";

it("reports bounded non-sensitive categories, not arbitrary errors", () => {
  expect(receiptFilename.test("2026-01-02-1200 inbox-pm.md")).toBe(true);
  expect(receiptFilename.test("receipt-status.json")).toBe(false);
  expect(safeReceiptReason("sections")).toBe("sections");
  expect(safeReceiptReason("unknown raw private error")).toBe("filesystem-or-unknown");
  expect(safeReceiptReason("raw", true)).toBe("invalid-metadata");
  const rows = Array.from({ length: 140 }, (_, i) => ({
    file: "2026-01-02-" + String(i).padStart(4, "0") + " report.md",
    reason: "accepted" as const,
  }));
  expect(receiptStatusEntries([...rows, {file:"../private.md",reason:"accepted"}])).toHaveLength(128);
});

it("writes status alongside receipts and does not rewrite unchanged content", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "cowork-status-"));
  try {
    const rows = [{file:"2026-01-02-1200 inbox-pm.md",reason:"sections" as const}];
    await writeReceiptStatus(dir, rows, new Date("2026-01-02T20:00:00Z"));
    const file = path.join(dir, "receipt-status.json");
    const first = await fs.readFile(file, "utf8");
    expect(JSON.parse(first).entries).toEqual(rows);
    await writeReceiptStatus(dir, rows, new Date("2026-01-02T20:01:00Z"));
    expect(await fs.readFile(file, "utf8")).toBe(first);
    await writeReceiptStatus(dir, [{...rows[0],reason:"accepted"}], new Date("2026-01-02T20:02:00Z"));
    expect(JSON.parse(await fs.readFile(file, "utf8")).entries[0].reason).toBe("accepted");
    expect(await fs.readdir(dir)).toEqual(["receipt-status.json"]);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

import { parseReport, scheduleName } from "../src/watcher/cowork";
it("accepts the middle-dot inbox title, Cowork owner and none report file", () => {
  const sample = [
    "---", "type: completion-report", "agent: Cowork", 'automation: "Task inbox report · PM"',
    "executed_at: 2026-01-02T12:00:00-08:00", "status: completed", 'report_file: "none"',
    "owner: Cowork", "approval_required: no", "---",
    "## Summary of findings", "Synthetic summary", "## Blockers", "None stated in the note.",
    "## Next recommended action", "Review.", "",
  ].join("\n");
  const result = parseReport(sample, Date.parse("2026-01-03T00:00:00Z"));
  expect(scheduleName(result.name)).toBe(scheduleName("Task inbox report · PM"));
  expect(result.ran_at).toBe("2026-01-02T20:00:00.000Z");
  expect(result.outcome).toBe("completed");
});
