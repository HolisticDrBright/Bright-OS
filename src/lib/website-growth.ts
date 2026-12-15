import { z } from "zod";

export const GROWTH_PREFIX = "website-growth-v1 ";
const count = z.number().int().nonnegative().nullable();
const number = z.number().finite().nonnegative().nullable();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const growthSchema = z.object({
  start: day, end: day, source: z.enum(["manual", "weekly"]),
  sessions: count, organicSessions: count, organicEngagementPct: number,
  gscClicks: count, gscImpressions: count, gscAveragePosition: number,
  appointmentViews: count, contactEvents: count, bookingClicks: count,
  gbpSessions: count, aiSessions: count,
  confirmedBookings: count, employerInquiries: count, affiliateConversions: count,
  organicKeywords: count, mapsKeywords: count, aiPrompts: count,
  mapsCompletedKeywords: count, mapsBaselineCenter: count, mapsBaselineFound: count,
  publishedPosts: count, scheduledPosts: count, refreshedPosts: count
}).strict().refine(x => x.start <= x.end && (x.organicEngagementPct === null || x.organicEngagementPct <= 100));

export type GrowthSnapshot = z.infer<typeof growthSchema>;

/** Do not return arbitrary report text. Unknown data stays null, never zero. */
export function parseGrowthReport(report: unknown): GrowthSnapshot | null {
  if (typeof report !== "string" || !report.startsWith(GROWTH_PREFIX) || report.length > 3000) return null;
  try {
    const parsed = growthSchema.safeParse(JSON.parse(report.slice(GROWTH_PREFIX.length)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function chooseGrowthSnapshot(rows: { ran_at: string; report: unknown }[]) {
  return [...rows].filter(x => Number.isFinite(Date.parse(x.ran_at)))
    .sort((a, b) => Date.parse(b.ran_at) - Date.parse(a.ran_at))
    .flatMap(row => { const snapshot = parseGrowthReport(row.report); return snapshot ? [{ ranAt: row.ran_at, snapshot }] : []; })[0] ?? null;
}
