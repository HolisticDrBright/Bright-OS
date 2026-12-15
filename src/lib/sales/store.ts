import { isDeepStrictEqual } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { schemas, sources, issues, SalesError, type Source, type Issue, type Readings } from "./model";
import { fileError, localSales } from "./local";
import { readCampaigns, readHold, readMail } from "./instantly";

export type Pull = () => Promise<{ at: string; value: unknown }>;
const provider = (load: () => Promise<unknown>) => async () => ({
  value: await load(),
  at: new Date().toISOString(),
});
export function readers(root = process.env.OBSIDIAN_VAULT_PATH): Record<Source, Pull> {
  const { ranking, deals, results, intelligence } = localSales(root);
  return {
    ranking,
    deals,
    results,
    intelligence,
    campaigns: provider(readCampaigns),
    mail: provider(readMail),
    hold: provider(readHold),
  };
}
export async function capture(source: Source, pull: Pull) {
  try {
    const { at, value } = await pull();
    const parsed = schemas[source].parse(value);
    const stamp = z.iso.datetime({ offset: true }).parse(at);
    if (Date.parse(at) > Date.now() + 60000) throw new SalesError("format");
    return { source, metrics: parsed, as_of: stamp, issue: null };
  } catch (e) {
    const issue =
      e instanceof SalesError
        ? e.code
        : e instanceof z.ZodError
          ? "format"
          : ["campaigns", "mail", "hold"].includes(source)
            ? "connection"
            : fileError(e);
    return { source, metrics: null, as_of: null, issue };
  }
}
export async function collect(db: SupabaseClient, pulls = readers()) {
  // Isolate quota, access and parsing failures. Never log bodies, records or secrets.
  const checked = await Promise.all(
    sources.map(async (source) => {
      const sample = await capture(source, pulls[source]);
      try {
        const { data, error } = await db
          .from("bright_sales_checks")
          .insert({ source, metrics: sample.metrics, issue: sample.issue, as_of: sample.as_of })
          .select("source,issue,as_of,metrics")
          .single();
        if (
          error ||
          data?.source !== source ||
          data.issue !== sample.issue ||
          (!sample.issue &&
            (Date.parse(data.as_of) !== Date.parse(sample.as_of) ||
              !isDeepStrictEqual(sample.metrics, data.metrics)))
        )
          return [source, "storage"];
        return [source, sample.issue ?? "checked"];
      } catch {
        return [source, "storage"];
      }
    }),
  );
  return Object.fromEntries(checked);
}
const timestamp = z.iso.datetime({ offset: true }).nullable();
const row = z
  .object({
    source: z.enum(sources),
    attempted: timestamp,
    success: timestamp,
    as_of: timestamp,
    issue: z.enum(Object.keys(issues) as Issue[]).nullable(),
    metrics: z.unknown(),
  })
  .strict();
export function unpack(rows: unknown[]): Readings {
  return Object.fromEntries(
    sources.map((key) => {
      const raw = rows.find((r) => (r as { source?: unknown })?.source === key);
      const entry = row.safeParse(raw);
      if (!entry.success)
        return [
          key,
          { attempted: null, success: null, asOf: null, value: null, issue: raw ? "format" : null },
        ];
      const { attempted, success, as_of, metrics, issue } = entry.data;
      const parsed = schemas[key].safeParse(metrics);
      const valid = success && as_of && parsed.success;
      return [
        key,
        {
          attempted,
          success: valid ? success : null,
          asOf: valid ? as_of : null,
          value: valid ? parsed.data : null,
          issue: issue ?? (valid ? null : "format"),
        },
      ];
    }),
  ) as Readings;
}
