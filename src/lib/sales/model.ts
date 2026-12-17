import { z } from "zod";

export const labels = {
  trades: "Trades",
  mapA: "Maps A · Control",
  mapB: "Maps B · Researched",
  corporate: "Owners & HR",
  hr: "HR workshop",
  owners: "Owners workshop",
  executive: "Executives",
  overview: "Executive overview",
  hold: "Alternates · Hold",
} as const;
export const groups = {
  trades: "Bright Digital",
  mapA: "Bright Digital",
  mapB: "Bright Digital",
  hold: "Bright Digital",
  corporate: "Corporate Wellness",
  hr: "Corporate Wellness",
  owners: "Corporate Wellness",
  executive: "Executive Wellness",
  overview: "Executive Wellness",
} as const;
export type Campaign = keyof typeof labels;
export const campaigns = Object.keys(labels) as Campaign[];
export const domainName = z
  .string()
  .max(253)
  .regex(/^(?:[a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,63}$/);
export const feeds = {
  campaigns: "Campaign performance",
  mail: "Sending domains",
  hold: "Sellbird review list",
  ranking: "Prospect scores",
  deals: "Deal stages",
  results: "Company outcomes",
  intelligence: "Research & offers",
} as const;
export type Source = keyof typeof feeds;
export const sources = Object.keys(feeds) as Source[];
const count = z.number().int().min(0).max(1e9);
const optional = count.nullable();
const item = z
  .object({
    key: z.enum(campaigns),
    status: z.int().min(-10).max(100),
    sent: count,
    contacted: count,
    replies: count,
    automatic: count,
    bounces: count,
    unsubscribed: count,
    interested: count,
    booked: count,
    won: count,
  })
  .strict();
const domain = z
  .object({
    key: domainName,
    total: count.min(1),
    active: count,
    warming: count,
    score: count.max(100).nullable(),
  })
  .strict();
const cohort = z
  .object({ companies: count, contacted: count, positive: count, booked: count, won: count })
  .strict();
export const offerCode = z
  .string()
  .regex(/^(BDS|CW|EW|ALP|DSS|DSP|THA|HR|EXEC|CORP|OFFER|TECH|DESKTOP|A|B)[-_]?\d{1,3}$/);
export const objections = ["Budget", "Timing", "Existing provider", "Fit", "Authority", "Other"] as const;
export const schemas = {
  campaigns: z
    .object({
      rows: z
        .array(item)
        .length(campaigns.length)
        .refine((a) => new Set(a.map((r) => r.key)).size === campaigns.length),
      extra: count,
    })
    .strict(),
  mail: z
    .array(domain)
    .length(4)
    .refine(
      (a) =>
        new Set(a.map((r) => r.key)).size === 4 &&
        a.every((r) => r.total >= r.active && r.total >= r.warming),
    ),
  hold: z.object({ waiting: count }).strict(),
  ranking: z
    .object({
      total: count,
      high: count,
      mid: count,
      low: count,
      issues: optional,
      qualified: optional,
      digital: optional,
      corporate: optional,
      executive: optional,
    })
    .strict(),
  deals: z
    .object({
      open: count,
      proposal: count,
      booked: count,
      won: count,
      lost: count,
      overdue: count,
      today: count,
      unscheduled: count,
      cents: z.int().min(0).max(1e13),
      unpriced: count,
      dueDate: z.iso.date(),
      offers: z.array(z.object({ code: offerCode, total: count, won: count }).strict()).max(80),
      reasons: z.array(z.object({ name: z.enum(objections), count }).strict()).max(objections.length),
    })
    .strict(),
  results: z.object({ a: cohort, b: cohort, objections: optional }).strict(),
  intelligence: z
    .object({
      brands: optional,
      competitors: optional,
      signals: optional,
      offers: optional,
      businesses: optional,
      objections: optional,
      website: optional,
      healthFlags: optional,
    })
    .strict(),
};
export type SalesData = { [S in Source]: z.infer<(typeof schemas)[S]> };
export type Issue =
  "missing" | "format" | "partial" | "access" | "connection" | "limit" | "config" | "stopped";
export const issues: Record<Issue, string> = {
  missing: "Source missing",
  format: "Check source format",
  partial: "Incomplete coverage",
  access: "Check access",
  connection: "Source unreachable",
  limit: "Check request or size limit",
  config: "Check configuration",
  stopped: "Stopped locally",
};
export class SalesError extends Error {
  constructor(public readonly code: Issue) {
    super(code);
  }
}
export type Reading<K extends Source> = {
  attempted: string | null;
  success: string | null;
  asOf: string | null;
  issue: Issue | null;
  value: SalesData[K] | null;
};
export type Readings = { [K in Source]: Reading<K> };
export type SalesDashboard = {
  feeds: Readings;
  storageError: boolean;
  relay: { at: string | null; issue: Issue | null };
  schedule: {
    next_at: string | null;
    success_at: string | null;
    outcome: string | null;
    paused: boolean;
  } | null;
  monitor: { checked_at: string; details: Record<string, string> } | null;
  files: { name: string; at: string | null }[];
  outcomes:
    | {
        division: string;
        pending: number;
        positive: number;
        optouts: number;
        booked: number;
        won: number;
        cents: number;
      }[]
    | null;
};
export function state(f: Reading<Source>, key: Source, now: number) {
  if (f.issue) return issues[f.issue];
  if (!f.success || !f.asOf || !f.value) return "Awaiting first sync";
  const age = now - Date.parse(f.asOf);
  if (!Number.isFinite(age) || age < -60000) return "Check clock";
  if (Date.parse(f.success) > now + 60000) return "Check clock";
  if (now - Date.parse(f.success) > 3600000) return "Sync overdue";
  if (["ranking", "intelligence", "results", "deals"].includes(key) && age > 86400000)
    return "Report older than 24h";
  if (["campaigns", "mail", "hold"].includes(key) && age > 3600000) return "Stale";
  if (key === "campaigns" && (f.value as SalesData["campaigns"]).extra) return "Unmapped campaigns";
  if (
    key === "intelligence" &&
    ["brands", "competitors", "offers"].some(
      (k) => (f.value as SalesData["intelligence"])[k as "brands" | "competitors" | "offers"] == null,
    )
  )
    return "Some counts unknown";
  return "Checked";
}
export function relayState(r: SalesDashboard["relay"], now: number) {
  if (r.issue) return issues[r.issue];
  const age = r.at ? now - Date.parse(r.at) : NaN;
  if (!Number.isFinite(age) || age < -60000) return "Heartbeat unverified";
  return age > 300000 ? "Heartbeat overdue" : "Recent heartbeat";
}
export function rate(n: number, d: number) {
  return d ? ((100 * n) / d).toFixed(1) + "%" : "—";
}
export function total(
  rows: SalesData["campaigns"]["rows"],
  key: Exclude<keyof z.infer<typeof item>, "key" | "status">,
) {
  return rows.reduce((s, r) => s + r[key], 0);
}
