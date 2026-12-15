import { z } from "zod";
import { fields, sources, validEntry } from "@/components/hud/business";

export const feedFields = {
  jane: ["due", "held", "cancelled", "no_shows", "gross_usd", "refunds_usd"],
  practice_better: ["due", "held", "cancelled", "no_shows", "gross_usd", "refunds_usd"],
  ghl: ["leads", "booked", "unassigned", "overdue", "stalled", "wellness_opt_ins"],
  affiliate: ["earned_usd", "pending_usd", "approved_usd", "reversed_usd", "paid_usd"],
  ga4: [
    "sessions",
    "active_users",
    "page_views",
    "appointment_page_view",
    "booking_route_click",
    "contact",
    "booking_completed",
    "purchase",
    "directory_click",
  ],
  gsc: ["clicks", "impressions"],
} as const;
export const feedLabels = {
  jane: "Jane · in person",
  practice_better: "Practice Better · virtual",
  ghl: "GoHighLevel · lead follow-up",
  affiliate: "Affiliates · commissions",
  ga4: "GA4 · site activity",
  gsc: "Search Console · organic search",
};
export type Feed = keyof typeof feedFields;
export const feeds = Object.keys(feedFields) as Feed[];
export const todayPT = (date = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
export const monthSchema = z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/);
export const manualSchema = z
  .object({
    rows: z
      .array(
        z
          .array(z.string().max(18))
          .length(fields.length)
          .refine((row) => row.every(validEntry)),
      )
      .length(sources.length),
  })
  .strict()
  .refine((x) => x.rows.some((row) => row.some(Boolean)));
export const aggregateSchema = z
  .object({
    source: z.enum(feeds),
    through: z.iso.date(),
    metrics: z.record(z.string(), z.number().finite().nonnegative().max(1e12).nullable()),
  })
  .strict()
  .superRefine((data, ctx) => {
    const allowed: readonly string[] = feedFields[data.source];
    if (
      !Object.values(data.metrics).some((x) => x !== null) ||
      data.through > todayPT() ||
      !monthSchema.safeParse(data.through.slice(0, 7)).success
    )
      ctx.addIssue({ code: "custom", message: "Missing totals or invalid date" });
    for (const [k, v] of Object.entries(data.metrics)) {
      if (!allowed.includes(k) || (v != null && !validEntry(String(v), k.endsWith("_usd") ? 6 : 0)))
        ctx.addIssue({ code: "custom", message: "Invalid aggregate" });
    }
  });
export type Aggregate = z.infer<typeof aggregateSchema>;
export type Entry<T> = {
  month: string;
  revision: number;
  origin: "import" | "vault" | "operator" | "google";
  recorded_at: string;
  payload: T;
};
export type MonthData = {
  manual: Entry<{ rows: string[][] }> | null;
  feeds: Entry<Aggregate>[];
};
export const revision = z.number().int().nonnegative().max(2147483646);
export const submission = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("manual"), month: monthSchema, revision, payload: manualSchema }).strict(),
  z.object({ kind: z.literal("aggregate"), month: monthSchema, revision, payload: aggregateSchema }).strict(),
  z
    .object({ kind: z.literal("google"), month: monthSchema, revision, source: z.enum(["ga4", "gsc"]) })
    .strict(),
]);
export function decodeMonth(rows: Record<string, unknown>[]): MonthData {
  const result: MonthData = { manual: null, feeds: [] };
  for (const row of rows) {
    const {
      month,
      revision: rev,
      origin,
      recorded_at,
    } = z
      .object({
        month: monthSchema,
        revision: z.number().int().positive(),
        origin: z.enum(["operator", "google", "vault", "import"]),
        recorded_at: z.iso.datetime({ offset: true }),
      })
      .parse(row);
    const meta = { month, revision: rev, origin, recorded_at };
    if (row.source === "manual") result.manual = { ...meta, payload: manualSchema.parse(row.payload) };
    else {
      const payload = aggregateSchema.parse(row.payload);
      if (payload.source !== row.source || payload.through.slice(0, 7) !== month)
        throw Error("Source mismatch");
      result.feeds.push({ ...meta, payload });
    }
  }
  return result;
}
export function reconciliation(a: Aggregate, rows: string[][]) {
  if (a.source !== "jane" && a.source !== "practice_better") return [];
  const row = rows[a.source === "jane" ? 0 : 1];
  return [1, 2, 3, 4, 6, 7].flatMap((i, n) => {
    const reported = a.metrics[feedFields.jane[n]];
    return row[i] !== "" && reported != null && Number(row[i]) !== reported ? [fields[i]] : [];
  });
}
export function aggregateTemplate(source: Feed, through: string) {
  return JSON.stringify(
    { source, through, metrics: Object.fromEntries(feedFields[source].map((k) => [k, null])) },
    null,
    2,
  );
}
