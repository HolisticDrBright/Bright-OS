import { z } from "zod";
import { isRetired } from "./marketing/portfolio";
import { roster } from "./relay";

export const businesses = [
  "The Holistic Approach",
  "Corporate Wellness",
  "Executive Wellness",
  "Bright Digital Solutions",
  "D-Spiked",
  "Affiliate marketplace",
  "Longevity Program",
  "AI Longevity Pro",
  "Petwell",
  "Software portfolio",
  "Bright 14",
  "Real estate",
  "Across businesses",
] as const;
export const businessLabel = (value: string) =>
  value === "Corporate Wellness Program" ? "Corporate Wellness" : value;
export const businessOptions = (brands: string[]) =>
  Array.from(new Set([...businesses, ...brands.filter(name=>!isRetired({name})).map(businessLabel)])).sort();
export const channels = ["Referral", "Website", "Partnership", "Affiliate", "Campaign", "Other"] as const;
export const salesStages = ["Discovery", "Qualified", "Proposal", "Booked", "Won", "Closed"] as const;
export const testStages = ["Proposed", "Running", "Adopt", "Revise", "Stop"] as const;
const text = (length: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(length)
    .refine(
      (s) => !/(?:\S+@\S+\.\S+|\b\d{3}[-. )]+\d{3}[-. ]\d{4}\b|https?:\/\/\S+\?)/i.test(s),
      "Remove contact details or URL parameters.",
    );
const common = {
  title: text(120),
  business: text(100),
  owner: z.enum(roster),
  due: z.iso.date(),
  next: text(400),
  sourceId: z.uuid().nullable(),
};
const metric = z.number().finite().min(-1e10).max(1e10);
export const plan = z
  .discriminatedUnion("kind", [
    z
      .object({
        ...common,
        kind: z.literal("opportunity"),
        channel: z.enum(channels),
        stage: z.enum(salesStages),
        cents: z.number().int().min(0).max(1e11).nullable(),
        chance: z.number().int().min(0).max(100).nullable(),
        expected: z.iso.date().nullable(),
      })
      .strict(),
    z
      .object({
        ...common,
        kind: z.literal("experiment"),
        stage: z.enum(testStages),
        hypothesis: text(400),
        measure: text(90),
        baseline: metric,
        target: metric,
        stop: text(300),
        actual: metric.nullable(),
        evidence: text(500).nullable(),
      })
      .strict(),
  ])
  .superRefine((p, ctx) => {
    const invalid = (message: string) => ctx.addIssue({ code: "custom", message });
    if (p.kind === "opportunity") {
      if (p.stage === "Won" && p.cents === null) invalid("Enter the confirmed value before marking won.");
    } else {
      if (p.target === p.baseline) invalid("Choose a target different from the baseline.");
      if (["Adopt", "Revise", "Stop"].includes(p.stage) && (p.actual === null || !p.evidence))
        invalid("Record the observed value and dated evidence for this decision.");
      if (p.actual !== null && !p.evidence) invalid("Include evidence for the observed value.");
      if (p.stage === "Proposed" && p.actual !== null) invalid("Start the test before recording a result.");
    }
  });
export const record = z.object({
  id: z.uuid(),
  revision: z.number().int().positive(),
  recorded_at: z.iso.datetime({ offset: true }),
  payload: plan,
});
export const submission = z
  .object({ id: z.uuid(), revision: z.number().int().min(0).max(2147483646), payload: plan })
  .strict();
export type Plan = z.infer<typeof plan>;
export type Entry = z.infer<typeof record>;
export type Opportunity = Extract<Plan, { kind: "opportunity" }>;
export type Experiment = Extract<Plan, { kind: "experiment" }>;
export const active = (p: Plan) =>
  p.kind === "opportunity" ? !["Closed", "Won"].includes(p.stage) : ["Proposed", "Running"].includes(p.stage);
export function forecast(plans: Plan[], today: string, days: number, shift = 0) {
  const end = new Date(Date.parse(today) + (days - 1) * 86400000).toISOString().slice(0, 10);
  let gross = 0,
    weighted = 0,
    scenario = 0,
    included = 0,
    missing = 0,
    past = 0,
    later = 0;
  for (const p of plans) {
    if (p.kind !== "opportunity" || !active(p)) continue;
    if (!p.expected || p.cents === null || p.chance === null) {
      missing++;
      continue;
    }
    if (p.expected < today) {
      past++;
      continue;
    }
    if (p.expected > end) {
      later++;
      continue;
    }
    included++;
    gross += p.cents;
    weighted += p.cents * p.chance;
    scenario += p.cents * Math.max(0, Math.min(100, p.chance + shift));
  }
  return {
    end,
    gross,
    weighted: Math.round(weighted / 100),
    scenario: Math.round(scenario / 100),
    included,
    missing,
    past,
    later,
  };
}
export function boardChecks(plans: Plan[], today: string) {
  const open = plans.filter(active);
  const due = open.filter((p) => p.due <= today).sort((a, b) => a.due.localeCompare(b.due));
  const expired = open.filter((p) => p.kind === "opportunity" && p.expected && p.expected < today);
  const missing = open.filter(
    (p) => p.kind === "opportunity" && (!p.expected || p.chance === null || p.cents === null),
  );
  const results = plans.filter((p): p is Experiment => p.kind === "experiment" && hit(p) !== null);
  const below = results.filter((p) => p.stage === "Adopt" && !hit(p));
  return { due, expired, missing, results, below };
}
export const dollars = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
export const hit = (p: Experiment) =>
  p.actual === null ? null : p.target > p.baseline ? p.actual >= p.target : p.actual <= p.target;
export type Meeting = { id: string; created_at: string; source: string; content: string };
export type PlanningData = {
  plans: Entry[] | null;
  meetings: Meeting[] | null;
  limited: boolean;
  meetingLimit: boolean;
};
export type Draft = {
  title: string;
  body: string;
  criteria: string;
  to?: string;
  parent?: string;
  brand?: string;
};
