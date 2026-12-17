import { z } from "zod";
import { todayPT } from "../business-metrics";

export const units = {
  clinic: "The Holistic Approach",
  digital: "Bright Digital Solutions",
  corporate: "Corporate Wellness",
  executive: "Executive Wellness",
  dspiked: "D-Spiked",
  longevity: "AI Longevity Pro",
  affiliate: "Affiliate marketplace",
  software: "Software portfolio",
  bright14: "Bright 14",
} as const;
export type Unit = keyof typeof units;
export const unitKeys = Object.keys(units) as Unit[];
export const sources = {
  search: "Search Console",
  organic: "GA4 · organic search",
  ga4: "GA4 · all channels",
  instagram: "Instagram",
  email: "Email",
  ghl: "GoHighLevel",
  jane: "Jane",
  practice_better: "Practice Better",
  sales: "Sales totals",
  product: "Product & releases",
  challenge: "Bright 14",
  sellbird: "Sellbird",
  affiliate: "Affiliate partners",
  quality: "Service & reviews",
} as const;
export type Feed = keyof typeof sources;
export const feeds = Object.keys(sources) as Feed[];
export const fieldMap = {
  search: ["clicks", "impressions"],
  organic: ["sessions", "engaged"],
  ga4: [
    "sessions",
    "active_users",
    "engaged",
    "page_views",
    "appointment_page_view",
    "booking_route_click",
    "booking_completed",
    "contact",
    "purchase",
    "directory_click",
  ],
  instagram: ["reach", "saves", "shares", "video_views", "followers", "clicks", "leads", "bookings"],
  email: ["sent", "delivered", "clicks", "unsubscribed", "leads", "bookings"],
  ghl: ["leads", "booked", "unassigned", "overdue", "stalled", "wellness_opt_ins", "open", "won", "lost"],
  jane: ["due", "held", "cancelled", "no_shows", "new_patients", "returning", "gross_usd", "refunds_usd"],
  practice_better: [
    "due",
    "held",
    "cancelled",
    "no_shows",
    "new_patients",
    "returning",
    "gross_usd",
    "refunds_usd",
  ],
  sales: [
    "leads",
    "qualified",
    "audits",
    "discovery",
    "proposals",
    "workshops",
    "enrollments",
    "contracts",
    "orders",
    "repeat_orders",
    "gross_usd",
    "refunds_usd",
    "costs_usd",
    "recurring_usd",
  ],
  product: [
    "waitlist",
    "activated",
    "active_users",
    "subscribers",
    "retained",
    "churned",
    "releases",
    "milestones",
    "store_impressions",
    "downloads",
    "trial_starts",
    "paid_activations",
    "orders",
    "repeat_orders",
  ],
  challenge: ["registrations", "participants", "completions", "bookings"],
  sellbird: [
    "placement_tests",
    "inbox",
    "spam",
    "verified_roles",
    "buying_signals",
    "offers_due",
    "offers_ready",
    "fulfilled",
    "qualified",
    "attributed_usd",
  ],
  affiliate: [
    "clicks",
    "orders",
    "pending_usd",
    "approved_usd",
    "earned_usd",
    "paid_usd",
    "reversed_usd",
    "promotions",
  ],
  quality: ["reviews", "new_reviews", "returning", "held"],
} as const;
export const forUnit = (b: Unit) =>
  feeds.filter((f) => {
    if (["jane", "practice_better", "quality"].includes(f)) return b === "clinic";
    if (f === "challenge") return b === "bright14";
    if (f === "affiliate") return b === "affiliate";
    if (f === "sellbird") return ["digital", "corporate", "executive"].includes(b);
    if (f === "product") return ["dspiked", "longevity", "software"].includes(b);
    return true;
  });
export const b2b = ["digital", "corporate", "executive"] as const;
export const channels = [
  "Apollo",
  "Sellbird",
  "Instantly",
  "Website",
  "GHL",
  "Instagram",
  "Referral",
  "Partner",
  "Other",
] as const;
export const isCash = (field: string) => field.endsWith("_usd");
export const label = (field: string) =>
  (
    ({
      appointment_page_view: "Appointment page views",
      booking_route_click: "Booking clicks",
      booking_completed: "Booking events",
      verified_roles: "Verified decision-makers",
      inbox: "Inbox placements",
      rejected: "Rejected imports",
      contact: "Contact events",
      purchase: "Purchase events",
      recurring_usd: "Recurring value (USD)",
      attributed_usd: "Attributed wins (USD)",
    }) as Record<string, string>
  )[field] ??
  field
    .replaceAll("_", " ")
    .replace(/^./, (c) => c.toUpperCase())
    .replace("usd", "USD");
export const cash = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
export const show = (n: number | null | undefined, metric: string) =>
  n == null ? "—" : isCash(metric) ? cash(n) : n.toLocaleString("en-US");
export function shift(day: string, n: number) {
  return new Date(Date.parse(day) + 86400000 * n).toISOString().slice(0, 10);
}
export const endMonth = (day: string) => {
  const d = new Date(day.slice(0, 7) + "-01");
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return d.toISOString().slice(0, 10);
};
export const sliceMonth = (day: string) => day.slice(0, 7) + "-01";
const date = z.iso.date().regex(/^20/);
const revision = z.int().nonnegative().max(2147483646);
const metric = z.number().nonnegative().finite().max(1e10);
const input = z
  .object({
    business: z.enum(unitKeys),
    feed: z.enum(feeds),
    day: date,
    through: date,
    period: z.enum(["day", "month", "goal"]),
    metrics: z.record(z.string(), metric),
    revision,
  })
  .strict();
export const snapshot = input.superRefine((s, c) => {
  const fail = () => c.addIssue({ code: "custom", message: "Invalid business, fields or dates" });
  if (!forUnit(s.business).includes(s.feed) || !Object.keys(s.metrics).length) fail();
  if (
    s.period === "day"
      ? s.day !== s.through
      : s.day !== sliceMonth(s.day) || s.through < s.day || s.through > endMonth(s.day)
  )
    fail();
  if (s.period === "goal" ? s.through !== endMonth(s.day) : s.through > todayPT()) fail();
  for (const [k, v] of Object.entries(s.metrics)) {
    if (!(fieldMap[s.feed] as readonly string[]).includes(k)) fail();
    if (isCash(k) ? Math.round(v * 100) / 100 !== v : !Number.isSafeInteger(v)) fail();
  }
  if (s.period !== "goal") {
    const m = s.metrics;
    if (
      m.engaged > m.sessions ||
      m.delivered > m.sent ||
      m.repeat_orders > m.orders ||
      m.clicks > m.impressions ||
      (m.spam ?? 0) + (m.inbox ?? 0) > m.placement_tests
    )
      fail();
  }
});
export type Slice = z.infer<typeof snapshot>;
export const origins = ["operator", "vault", "google", "openseo", "ghl"] as const;
export type Row = Slice & { origin: (typeof origins)[number]; recorded_at: string };
export const rowSchema = z
  .object({ origin: z.enum(origins), recorded_at: z.iso.datetime({ offset: true }) })
  .passthrough()
  .transform((value, c) => {
    const { origin, recorded_at, ...s } = value;
    const result = snapshot.safeParse(s);
    if (!result.success || !result.data.revision) {
      c.addIssue({ code: "custom", message: "Invalid stored metric" });
      return z.NEVER;
    }
    return { ...result.data, origin, recorded_at };
  });
export const touch = z
  .object({
    plan_id: z.uuid(),
    plan_revision: revision.min(1),
    revision,
    origin: z.enum(channels),
    via: z.array(z.enum(channels)).max(8),
    thread_key: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .nullable(),
  })
  .strict()
  .refine((s) => new Set([s.origin, ...s.via]).size === s.via.length + 1);
export type Touch = z.infer<typeof touch>;
export const review = z
  .object({
    slug: z.string().regex(/^[a-z0-9_-]{1,80}$/),
    ran_at: z.iso.datetime({ offset: true }),
    minutes_before: z.int().min(0).max(1440),
    minutes_after: z.int().min(0).max(1440),
    useful: z.boolean(),
    opportunities: z.int().min(0).max(1000),
    revision,
  })
  .strict();
export type Review = z.infer<typeof review>;
export const action = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("measure"), value: snapshot }).strict(),
  z.object({ kind: z.literal("touch"), value: touch }).strict(),
  z.object({ kind: z.literal("review"), value: review }).strict(),
]);
export type Action = z.infer<typeof action>;
export const identity = (row: Pick<Slice, "business" | "feed" | "day" | "period">) =>
  [row.business, row.feed, row.period, row.day].join("/");
export const division = (unit: Unit) => (unit === "digital" ? "Bright Digital" : units[unit]);
export const unitFor = (business: string) =>
  unitKeys.find(
    (k) => units[k] === business || (k === "corporate" && business === "Corporate Wellness Program"),
  );
export const directions = new Set([
  "unsubscribed",
  "spam",
  "offers_due",
  "overdue",
  "stalled",
  "unassigned",
  "churned",
  "no_shows",
  "refunds_usd",
  "costs_usd",
  "cancelled",
]);
export const stocks = new Set([
  "unassigned",
  "overdue",
  "stalled",
  "open",
  "won",
  "lost",
  "reviews",
  "waitlist",
  "active_users",
  "subscribers",
  "promotions",
  "recurring_usd",
  "offers_due",
  "offers_ready",
  "reach",
  "followers",
  "retained",
]);
export type Pulse = {
  checked_at: string;
  schedule_issues: number | null;
  overdue_relays: number | null;
  source_issues: number | null;
  inbox_ok: boolean | null;
  relay_ok: boolean | null;
  brief_ok: boolean | null;
  imported: number;
  rejected: number;
  ghl: "off" | "error" | "ok";
  google: "off" | "error" | "ok";
};
export type Run = { slug: string; ran_at: string; outcome: string };
export type Receipt = {
  slug: string;
  owner: string;
  title: string;
  status: string;
  due: string | null;
  success: string | null;
  at: string | null;
  next: string | null;
};
export type Coverage = {
  jobs: Receipt[];
  campaigns: import("../sales/model").Reading<"campaigns">;
  overdue: number | null;
  verified: number | null;
  acknowledged: number | null;
  pending: number | null;
  unverified: number | null;
  review: number | null;
  sourceIssues: number | null;
  relay: boolean | null;
  inbox: boolean | null;
  brief: boolean | null;
  gaps: string[];
};
export type Summary = {
  rows: Row[];
  monthly: import("../business-metrics").MonthData[];
  touches: Touch[];
  reviews: Review[];
  runs: Run[];
  coverage: Coverage;
  pulses: Pulse[];
  usage: { runs: number; usd: number | null; minutes: number | null; tokens: number | null };
  threads: { thread_key: string; division: string; stage: string; category: string; received_at: string }[];
  gaps: string[];
  today: string;
  now: string;
};

export const concern = (s: string) =>
  [
    "Failed",
    "Partial",
    "Provider evidence missing",
    "Latest run unverified",
    "Check clock",
    "Receipt overdue",
    "Output missing",
  ].includes(s);
