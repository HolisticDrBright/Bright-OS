import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { aggregateSchema, revision } from "@/lib/business-metrics";
import { appendSnapshot, Conflict } from "@/lib/business-store";

// A deliberately narrow drop folder. No recursive scans, spreadsheets,
// free-text notes, file moves, defaults to zero or patient-level exports.
export const aggregateFile = z.object({ revision, payload: aggregateSchema }).strict();
export async function importAggregate(db: SupabaseClient, vault: string, file: string) {
  if (!/^(jane|practice_better|ghl|affiliate|ga4|gsc)-20\d\d-(0[1-9]|1[0-2])\.json$/.test(file))
    throw Error("Filename");
  const base = await fs.realpath(vault);
  const target = path.join(base, "BrightOS", "Aggregates", file);
  if ((await fs.realpath(target)) !== target) throw Error("Path");
  const stat = await fs.lstat(target);
  if (!stat.isFile() || stat.size > 8192) throw Error("Invalid import");
  const { payload, revision } = aggregateFile.parse(JSON.parse(await fs.readFile(target, "utf8")));
  const month = payload.through.slice(0, 7);
  if (file !== payload.source + "-" + month + ".json") throw Error("Period");
  return appendSnapshot(db, month, payload, revision, "vault");
}

export function watchAggregates(db: SupabaseClient, vault: string) {
  const dir = path.join(vault, "BrightOS", "Aggregates");
  const done = new Map<string, string>();
  let busy = false;
  async function scan() {
    if (busy) return;
    busy = true;
    try {
      if ((await fs.realpath(dir)) !== path.join(await fs.realpath(vault), "BrightOS", "Aggregates"))
        throw Error("Path");
      for (const f of await fs.readdir(dir, { withFileTypes: true })) {
        if (!f.isFile() || !f.name.endsWith(".json")) continue;
        const stat = await fs.lstat(path.join(dir, f.name));
        const key = stat.mtimeMs + "-" + stat.size;
        if (done.get(f.name) === key || Date.now() - stat.mtimeMs < 3000) continue;
        try {
          await importAggregate(db, vault, f.name);
          done.set(f.name, key);
        } catch (e) {
          if (e instanceof Conflict) {
            done.set(f.name, key);
            console.warn("[metrics] Existing revision preserved. Check the Business tab.");
          } else console.warn("[metrics] Skipped import. Check aggregate schema, storage and revision.");
        }
      }
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") console.warn("[metrics] Import folder unavailable");
    } finally {
      busy = false;
    }
  }
  void scan();
  return setInterval(() => void scan(), 60000);
}
