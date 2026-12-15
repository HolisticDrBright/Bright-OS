import { isDeepStrictEqual } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decodeMonth, todayPT } from "../business-metrics";
import {
  action,
  snapshot,
  rowSchema,
  review,
  touch,
  b2b,
  division,
  shift,
  unitFor,
  type Action,
  type Row,
  type Summary,
  type Slice,
} from "./model";
import { watch } from "./watchdog";
export class Stale extends Error {}
export const fields = "day,business,period,feed,through,revision,origin,metrics,recorded_at";
const touchCols = "plan_id,plan_revision,revision,origin,via,thread_key";
const reviewCols = "slug,ran_at,revision,minutes_before,minutes_after,useful,opportunities";
export async function readSummary(db: SupabaseClient, now = new Date()): Promise<Summary> {
  const today = todayPT(now),
    start = shift(today, -550),
    since = new Date(+now - 30 * 86400000).toISOString();
  const gaps: string[] = [];
  const rows: Row[] = [];
  for (let i = 0; i < 20; i++) {
    const response = await db
      .from("bright_indicator_latest")
      .select(fields, { count: "exact" })
      .gte("day", start)
      .order("day", { ascending: false })
      .order("business")
      .order("feed")
      .order("period")
      .range(i * 500, i * 500 + 499);
    if (response.error || !response.data) {
      gaps.push("Scorecard data unavailable");
      break;
    }
    for (const raw of response.data) {
      const parsed = rowSchema.safeParse(raw);
      if (parsed.success) rows.push(parsed.data);
      else if (!gaps.includes("Unsupported reading")) gaps.push("Unsupported reading");
    }
    if (response.count != null && i * 500 + response.data.length >= response.count) break;
    if (response.data.length < 500 || i === 19) {
      gaps.push("Indicator history incomplete");
      break;
    }
  }
  const [coverage, legacy, links, feedback, receipts, pulses, usage, threads] = await Promise.all([
    watch(db, +now),
    db
      .from("bright_business_latest")
      .select("month,source,revision,origin,payload,recorded_at")
      .gte("month", start.slice(0, 7)),
    db.from("bright_touch_latest").select(touchCols, { count: "exact" }).limit(1000),
    db.from("bright_review_latest").select(reviewCols, { count: "exact" }).gte("ran_at", since).limit(1000),
    db
      .from("bright_runs")
      .select("slug,ran_at,outcome", { count: "exact" })
      .gte("ran_at", since)
      .lte("ran_at", now.toISOString())
      .order("ran_at", { ascending: false })
      .limit(1000),
    db
      .from("bright_pulses")
      .select(
        "checked_at,schedule_issues,overdue_relays,source_issues,relay_ok,brief_ok,inbox_ok,imported,rejected,ghl,google",
      )
      .order("checked_at", { ascending: false })
      .limit(12),
    db
      .from("agent_sessions")
      .select("cost_usd,input_tokens,output_tokens,duration_s", { count: "exact" })
      .gte("started_at", since)
      .lte("started_at", now.toISOString())
      .limit(1000),
    db
      .from("outreach_review")
      .select("thread_key,division,stage,category,received_at", { count: "exact" })
      .eq("category", "Possible interest")
      .order("received_at", { ascending: false })
      .limit(500),
  ]);
  if (legacy.error) gaps.push("Monthly totals");
  if (pulses.error) gaps.push("Watcher history");
  for (const [name, r] of [
    ["Source links", links],
    ["Impact reviews", feedback],
    ["Run history", receipts],
    ["Metering", usage],
    ["Interest queue", threads],
  ] as const) {
    if (r.error || r.count == null || r.count > (r.data?.length ?? 0)) gaps.push(name + " incomplete");
  }
  const monthly: Summary["monthly"] = [];
  for (const month of new Set((legacy.data ?? []).map((x) => x.month)))
    try {
      monthly.push(decodeMonth(legacy.data!.filter((x) => x.month === month)));
    } catch {
      gaps.push("Unsupported monthly totals");
    }
  const sessions = usage.data ?? [];
  const sum = (field: keyof (typeof sessions)[number]) =>
    sessions.length &&
    !gaps.includes("Metering incomplete") &&
    sessions.every((r) => Number.isFinite(r[field]))
      ? sessions.reduce((s, r) => s + r[field], 0)
      : null;
  const input = sum("input_tokens"),
    output = sum("output_tokens"),
    seconds = sum("duration_s");
  return {
    today,
    now: now.toISOString(),
    coverage,
    rows,
    monthly,
    touches: touch.array().parse(links.data ?? []),
    reviews: review.array().parse(feedback.data ?? []),
    runs: receipts.data ?? [],
    pulses: pulses.data ?? [],
    usage: {
      runs: sessions.length,
      usd: sum("cost_usd"),
      minutes: seconds === null ? null : seconds / 60,
      tokens: input === null || output === null ? null : input + output,
    },
    threads: threads.data ?? [],
    gaps: [...gaps, ...coverage.gaps],
  };
}
export async function latest(db: SupabaseClient, v: Slice) {
  const { data, error } = await db
    .from("bright_indicator_latest")
    .select(fields)
    .eq("day", v.day)
    .eq("period", v.period)
    .eq("business", v.business)
    .eq("feed", v.feed)
    .maybeSingle();
  if (error) throw Error();
  return data ? rowSchema.parse(data) : null;
}
export async function saveSlice(db: SupabaseClient, raw: Slice, origin: Row["origin"]) {
  const v = snapshot.parse(raw),
    prior = await latest(db, v);
  if (prior && prior.through === v.through && isDeepStrictEqual(prior.metrics, v.metrics)) return false;
  if ((prior?.revision ?? 0) !== v.revision || (prior && prior.through > v.through)) throw new Stale();
  if (prior && origin !== "operator" && prior.origin !== origin) throw new Stale();
  const next = { ...v, revision: v.revision + 1, origin };
  const r = await db.from("bright_indicators").insert(next).select("revision").single();
  if (r.error?.code === "23505") throw new Stale();
  if (r.error || r.data?.revision !== next.revision) throw Error();
  const after = await latest(db, v);
  if (
    !after ||
    after.revision !== next.revision ||
    after.through !== v.through ||
    !isDeepStrictEqual(after.metrics, v.metrics)
  )
    throw Error();
  return true;
}
export async function save(db: SupabaseClient, raw: Action) {
  const input = action.parse(raw);
  if (input.kind === "measure") return saveSlice(db, input.value, "operator");
  const n = input.value.revision + 1;
  if (input.kind === "review") {
    const v = input.value;
    const run = await db
      .from("bright_runs")
      .select("outcome")
      .eq("slug", v.slug)
      .eq("ran_at", v.ran_at)
      .maybeSingle();
    if (run.error || !run.data || run.data.outcome === "in_progress") throw new Stale();
    const previous = await db
      .from("bright_review_latest")
      .select("revision")
      .eq("slug", v.slug)
      .eq("ran_at", v.ran_at)
      .maybeSingle();
    if (previous.error || (previous.data?.revision ?? 0) !== v.revision) throw new Stale();
    const { data, error } = await db
      .from("bright_run_reviews")
      .insert({ ...v, revision: n })
      .select(reviewCols)
      .single();
    if (error?.code === "23505") throw new Stale();
    if (
      error ||
      !data ||
      Date.parse(data.ran_at) !== Date.parse(v.ran_at) ||
      !isDeepStrictEqual({ ...data, ran_at: v.ran_at }, { ...v, revision: n })
    )
      throw Error();
    return true;
  }
  const v = input.value;
  const item = await db
    .from("bright_plans_latest")
    .select("revision,payload")
    .eq("id", v.plan_id)
    .maybeSingle();
  const plan = item.data?.payload,
    b = unitFor(plan?.business);
  if (
    item.error ||
    !b ||
    !b2b.some((x) => x === b) ||
    plan.kind !== "opportunity" ||
    item.data?.revision !== v.plan_revision
  )
    throw new Stale();
  const prev = await db.from("bright_touch_latest").select(touchCols).eq("plan_id", v.plan_id).maybeSingle();
  if (
    prev.error ||
    (prev.data?.revision ?? 0) !== v.revision ||
    (prev.data && prev.data.thread_key !== v.thread_key)
  )
    throw new Stale();
  if (v.thread_key) {
    const thread = await db
      .from("outreach_review")
      .select("division,category,stage")
      .eq("thread_key", v.thread_key)
      .maybeSingle();
    if (
      thread.error ||
      thread.data?.division !== division(b) ||
      thread.data.category !== "Possible interest" ||
      thread.data.stage === "closed" ||
      ![v.origin, ...v.via].includes("Instantly")
    )
      throw new Stale();
  }
  const next = { ...v, revision: n };
  const result = await db.from("bright_touchpoints").insert(next).select(touchCols).single();
  if (result.error?.code === "23505") throw new Stale();
  if (result.error || !isDeepStrictEqual(result.data, next)) throw Error();
  return true;
}
