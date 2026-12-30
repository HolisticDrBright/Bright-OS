import fs from "node:fs/promises";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { persistReceipt } from "./cowork-persistence";
import { readReceiptFile } from "./cowork-recovery";
import { receiptFilename, safeReceiptReason, writeReceiptStatus, type ReceiptObservation } from "./cowork-diagnostics";

const schema = z
  .object({
    type: z.literal("completion-report"),
    agent: z.literal("Cowork"),
    automation: z.string().min(1).max(150),
    executed_at: z
      .string()
      .datetime({ offset: true })
      .regex(/-0[78]:00$/),
    status: z.enum(["completed", "completed_no_change", "partial", "failed"]),
    owner: z.enum(["Dr. Bright", "Codex", "Cowork", "Alyssa"]),
    approval_required: z.enum(["yes", "no"]),
    report_file: z
      .string()
      .min(1)
      .max(500)
      .refine((s) => s === "none" || (!/^(\/|\\)|:|\.\./.test(s) && s.endsWith(".md"))),
  })
  .strict();

export function parseReport(raw: string, now = Date.now()) {
  const parts = raw
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .match(/^---\n([\s\S]*?)\n---\n([\s\S]+)$/);
  if (!parts || raw.length > 32000) throw Error("format");
  const fields: Record<string, string> = Object.create(null);
  for (const line of parts[1].split("\n")) {
    if (!line.trim()) continue;
    const m = line.match(/^([a-z_]+):\s*(.+)$/);
    if (!m || m[1] in fields) throw Error("field");
    fields[m[1]] = m[2].trim().replace(/^"(.*)"$/, "$1");
  }
  const f = schema.parse(fields),
    body = parts[2].trim();
  const date = new Date(f.executed_at);
  const pt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
  if (date.getTime() > now + 60000 || pt.replace(" ", "T") !== f.executed_at.slice(0, 16))
    throw Error("timestamp");
  if (
    !/^## Summary of findings\n[\s\S]+\n## Blockers\n[\s\S]+\n## Next recommended action\n[\s\S]+$/i.test(
      body,
    )
  )
    throw Error("sections");
  const report = [
    "Cowork · " + f.automation,
    "Next owner: " + f.owner + " · Approval required: " + f.approval_required,
    "Report: " + f.report_file,
    "",
    body,
  ].join("\n");
  return {
    name: f.automation,
    local: f.executed_at,
    file: f.report_file,
    ran_at: date.toISOString(),
    outcome: f.status === "completed_no_change" ? "no_update" : f.status,
    report,
  };
}
export function scheduleName(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/^bright os /, "")
    .replace(/^bi-weekly crypto portfolio review$/, "crypto portfolio review")
    .replace(/^keep\s*[-–—]\s*morning brief v2$/, "executive morning briefing");
}
export async function checkBrief(vault: string | undefined, file: string, day: string) {
  const expected = "BrightOS/Executive Briefings/" + day + " Morning Brief.md";
  if (!vault || file.replaceAll("\\", "/").replace(/^Work\//, "") !== expected)
    throw Error("brief path missing");
  const target = path.join(await fs.realpath(vault), expected);
  const st = await fs.lstat(target);
  if (
    !st.isFile() ||
    !st.size ||
    st.size > 262144 ||
    (await fs.realpath(target)) !== target ||
    !(await fs.readFile(target, "utf8")).trim()
  )
    throw Error("brief unavailable");
}
export async function ingest(db: SupabaseClient, raw: string, vault?: string) {
  const { name, local, file, ...row } = parseReport(raw);
  const manual = name === "Bright OS setup session (manual)";
  let slug = "";
  if (!manual) {
    const { data, error } = await db
      .from("bright_schedules")
      .select("title,slug,paused")
      .eq("owner", "Cowork");
    if (error) throw Error("schedule lookup");
    const title = scheduleName(name);
    const match = (data ?? []).filter((x) => !x.paused && scheduleName(x.title) === title);
    if (match.length !== 1) throw Error("unknown or ambiguous schedule");
    slug = match[0].slug;
    if (slug === "briefing" && ["completed", "no_update"].includes(row.outcome)) {
      await checkBrief(vault, file, local.slice(0, 10));
    }
  }
  const table = manual ? "bright_manual_reports" : "bright_runs";
  const status = await persistReceipt(row,
    () => manual ? db.from(table).insert(row) : db.from(table).insert({ ...row, slug }),
    () => {
      let q = db.from(table).select("outcome,report").eq("ran_at", row.ran_at);
      if (!manual) q = q.eq("slug", slug);
      return q.single();
    },
  );
  return { status, executionKey: (manual ? "manual" : slug) + ":" + row.ran_at };
}

export function watchReports(db: SupabaseClient, vault: string) {
  const dir = path.join(vault, "BrightOS", "Agent Reports", "Cowork");
  const done = new Map<string, string>();
  let busy = false;
  async function scan() {
    if (busy) return;
    busy = true;
    try {
      const root = await fs.realpath(vault);
      if (path.relative(root, await fs.realpath(dir)) !== path.join("BrightOS", "Agent Reports", "Cowork"))
        throw Error("path");
      const observations: ReceiptObservation[] = [];
      for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
        const file = entry.name;
        if (!receiptFilename.test(file)) continue;
        if (!entry.isFile()) {
          observations.push({ file, reason: "not-regular-file" });
          continue;
        }
        try {
          const full = path.join(dir, file),
            stat = await fs.lstat(full);
          if (!stat.isFile()) { observations.push({ file, reason: "not-regular-file" }); continue; }
          if (stat.size > 64000) { observations.push({ file, reason: "too-large" }); continue; }
          if (Date.now() - stat.mtimeMs < 2500) { observations.push({ file, reason: "not-stable" }); continue; }
          const key = stat.mtimeMs + "-" + stat.size;
          if (done.get(file) === key) { observations.push({ file, reason: "accepted" }); continue; }
          await ingest(db, await readReceiptFile(vault, file), vault);
          done.set(file, key);
          observations.push({ file, reason: "accepted" });
        } catch (e) {
          const reason = safeReceiptReason(e instanceof Error ? e.message : null, e instanceof z.ZodError);
          observations.push({ file, reason });
          console.warn("[Cowork] skipped", file, reason);
        }
      }
      try { await writeReceiptStatus(dir, observations); }
      catch { console.warn("[Cowork] receipt status file unavailable"); }
    } catch {
      console.warn("[Cowork] report folder unavailable");
    } finally {
      busy = false;
    }
  }
  void scan();
  return setInterval(() => void scan(), 60000);
}
