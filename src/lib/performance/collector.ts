import fs from "node:fs/promises";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { googleConfigured, readGoogle } from "../business-google";
import { googleReason } from "../google-report-diagnostics";
import { todayPT } from "../business-metrics";
import { b2b, concern, identity, shift, snapshot, type Pulse, type Slice } from "./model";
import { latest, saveSlice } from "./store";
import { watch } from "./watchdog";

const paths = ["Aggregates/Performance.json", "Outreach/Data/BrightOS.json"] as const;
export async function batch(root: string, name: (typeof paths)[number]) {
  if (!path.isAbsolute(root) || !paths.includes(name)) throw Error();
  const real = await fs.realpath(root);
  const file = path.join(
    real,
    path.basename(path.resolve(root)).toLowerCase() === "work" ? "" : "Work",
    "BrightOS",
    name,
  );
  const stat = await fs.lstat(file);
  if (
    !stat.isFile() ||
    stat.nlink !== 1 ||
    stat.size < 2 ||
    stat.size > 131072 ||
    stat.mtimeMs > Date.now() + 60000 ||
    path.relative(file, await fs.realpath(file)) !== ""
  )
    throw Error();
  const fd = await fs.open(file, "r");
  try {
    const safe = async () => {
      const s = await fd.stat();
      if (
        s.dev !== stat.dev ||
        s.ino !== stat.ino ||
        s.nlink !== 1 ||
        s.mtimeMs !== stat.mtimeMs ||
        s.size !== stat.size
      )
        throw Error();
    };
    await safe();
    const buf = Buffer.alloc(stat.size + 1);
    if ((await fd.read(buf, 0, buf.length, 0)).bytesRead !== stat.size) throw Error();
    await safe();
    const value = z
      .object({ version: z.literal(1), rows: snapshot.array().min(1).max(100) })
      .strict()
      .parse(JSON.parse(buf.toString("utf8", 0, stat.size).replace(/^\uFEFF/, "")));
    const keys = value.rows.map(identity);
    if (
      new Set(keys).size !== keys.length ||
      (name === paths[1] && value.rows.some((x) => x.feed !== "sellbird" || x.period === "goal"))
    )
      throw Error();
    return value.rows;
  } finally {
    await fd.close();
  }
}

export async function pipelineCounts(
  locationId: string,
  pipelineId: string,
  key: string,
  f: typeof fetch = fetch,
) {
  if (!key || ![locationId, pipelineId].every((x) => /^[A-Za-z0-9_-]{6,100}$/.test(x))) throw Error();
  const counts: Record<string, number> = {};
  for (const status of ["open", "won", "lost"]) {
    const params = new URLSearchParams({ locationId, pipelineId, status, limit: "1" });
    const res = await f("https://services.leadconnectorhq.com/opportunities/search?" + params, {
      method: "GET",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(9000),
      headers: { Authorization: "Bearer " + key, Version: "2021-07-28", Accept: "application/json" },
    });
    if (!res.ok) throw Error();
    const { opportunities, meta } = await res.json();
    if (
      !Number.isSafeInteger(meta?.total) ||
      meta.total < 0 ||
      !Array.isArray(opportunities) ||
      opportunities.length !== Math.min(1, meta.total)
    )
      throw Error();
    if (
      opportunities.some(
        (row) =>
          row?.pipelineId !== pipelineId ||
          row.status !== status ||
          (row.locationId != null && row.locationId !== locationId),
      )
    )
      throw Error();
    counts[status] = meta.total;
  }
  return counts;
}

type Status = Pick<Pulse, "google" | "ghl">;
async function providers(db: SupabaseClient, today: string, now: Date) {
  const status: Status = { google: "off", ghl: "off" };
  let imported = 0;
  async function write(slice: Slice, origin: "ghl" | "google") {
    const old = await latest(db, slice);
    if (old?.origin === "openseo" && origin === "google") return;
    if (await saveSlice(db, { ...slice, revision: old?.revision ?? 0 }, origin)) imported++;
  }
  const env = process.env;
  const configured = b2b
    .map((business) => ({ business, id: env["BRIGHT_GHL_" + business.toUpperCase() + "_PIPELINE"] }))
    .filter((x) => !!x.id);
  if (configured.length) {
    if (new Set(configured.map((x) => x.id)).size !== configured.length) status.ghl = "error";
    else {
      status.ghl = "ok";
      for (const { business, id } of configured)
        try {
          const metrics = await pipelineCounts(env.GHL_LOCATION_ID ?? "", id!, env.GHL_API_KEY ?? "");
          await write(
            { business, feed: "ghl", day: today, through: today, period: "day", revision: 0, metrics },
            "ghl",
          );
        } catch {
          status.ghl = "error";
        }
    }
  }
  for (const source of ["ga4", "gsc"] as const) {
    if (!googleConfigured(source)) continue;
    if (status.google === "off") status.google = "ok";
    let stage: "read" | "write" = "read";
    try {
      const day = shift(today, source === "ga4" ? -1 : -3);
      const result = await readGoogle(source, day.slice(0, 7), fetch, now, day);
      const metrics = Object.fromEntries(
        Object.entries(result.metrics).filter(([, n]) => n != null),
      ) as Record<string, number>;
      stage = "write";
      await write(
        {
          business: "clinic",
          feed: source === "gsc" ? "search" : source,
          period: "day",
          day,
          through: day,
          revision: 0,
          metrics,
        },
        "google",
      );
    } catch (error) {
      status.google = "error";
      console.warn("[performance] Google", source, stage === "write" ? "persistence" : googleReason(error));
    }
  }
  return { status, imported };
}
// Process-local cache. Restarting can only append changed readings.
export function sampler(db: SupabaseClient, root = process.env.OBSIDIAN_VAULT_PATH) {
  let checked = 0,
    status: Status = { ghl: "off", google: "off" };
  return async (now = new Date()) => {
    let imported = 0,
      rejected = 0;
    if (root)
      for (const name of paths) {
        try {
          for (const row of await batch(root, name))
            try {
              if (await saveSlice(db, row, "vault")) imported++;
            } catch {
              rejected++;
            }
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== "ENOENT") rejected++;
        }
      }
    if (!checked || +now - checked >= 3600000 || +now < checked) {
      const result = await providers(db, todayPT(now), now);
      status = result.status;
      imported += result.imported;
      checked = +now;
    }
    const c = await watch(db, +now, root);
    const pulse: Omit<Pulse, "checked_at"> = {
      schedule_issues: c.jobs.length ? c.jobs.filter((x) => concern(x.status)).length : null,
      overdue_relays: c.overdue,
      source_issues: c.sourceIssues,
      inbox_ok: c.inbox,
      relay_ok: c.relay,
      brief_ok: c.brief,
      imported,
      rejected,
      ...status,
    };
    const r = await db.from("bright_pulses").insert(pulse).select("checked_at").single();
    if (r.error?.code === "23505") return null;
    if (r.error || !r.data?.checked_at) throw Error();
    return { ...pulse, checked_at: r.data.checked_at };
  };
}
