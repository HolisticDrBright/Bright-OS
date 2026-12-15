import type { SupabaseClient } from "@supabase/supabase-js";
import {
  decodeMonth,
  aggregateSchema,
  manualSchema,
  monthSchema,
  revision,
  type Aggregate,
  type Entry,
} from "./business-metrics";
export async function readMonth(db: SupabaseClient, month: string) {
  const { data, error } = await db
    .from("bright_business_latest")
    .select("month,source,revision,origin,recorded_at,payload")
    .eq("month", monthSchema.parse(month));
  if (error) throw Error("Metrics unavailable");
  return decodeMonth(data ?? []);
}
export class Conflict extends Error {}
export async function appendSnapshot(
  db: SupabaseClient,
  month: string,
  payload: Aggregate | { rows: string[][] },
  expected: number,
  origin: Entry<never>["origin"],
) {
  const checked = "rows" in payload ? manualSchema.parse(payload) : aggregateSchema.parse(payload);
  const source = "source" in checked ? checked.source : "manual";
  if ("through" in checked && checked.through.slice(0, 7) !== monthSchema.parse(month))
    throw Error("Period mismatch");
  const current = await readMonth(db, month);
  const prev = source === "manual" ? current.manual : current.feeds.find((f) => f.payload.source === source);
  if ((prev?.revision ?? 0) !== revision.parse(expected)) throw new Conflict();
  if (prev && "through" in checked && "through" in prev.payload && prev.payload.through > checked.through)
    throw new Conflict();
  const { data, error } = await db
    .from("bright_business_metrics")
    .insert({ month, source, revision: expected + 1, origin, payload: checked })
    .select("revision")
    .single();
  if (error?.code === "23505") throw new Conflict();
  if (error || data?.revision !== expected + 1) throw Error("Write unavailable");
  const saved = await readMonth(db, month);
  const after = source === "manual" ? saved.manual : saved.feeds.find((f) => f.payload.source === source);
  if (after?.revision !== expected + 1) throw new Conflict();
  return saved;
}
