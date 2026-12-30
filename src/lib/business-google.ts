import { getAccessToken } from "./gsc";
import { GoogleReadError, statusReason } from "./google-report-diagnostics";
import { aggregateSchema, feedFields, todayPT, type Aggregate } from "./business-metrics";

export function reportingEnd(month: string, now: Date, lag: number) {
  const day = new Date(todayPT(now) + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() - lag);
  const end = new Date(month + "-01T00:00:00Z");
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return new Date(Math.min(+day, +end)).toISOString().slice(0, 10);
}
export function googleConfigured(source: "ga4" | "gsc") {
  return Boolean(
    process.env.GSC_CLIENT_EMAIL &&
    process.env.GSC_PRIVATE_KEY &&
    (source === "ga4" ? /^\d+$/.test(process.env.BRIGHT_GA4_PROPERTY ?? "") : process.env.BRIGHT_GSC_SITE),
  );
}
export async function readGoogle(
  source: "ga4" | "gsc",
  month: string,
  f: typeof fetch = fetch,
  now = new Date(),
  onlyDay?: string,
): Promise<Aggregate> {
  const startDate = onlyDay ?? month + "-01";
  const latest = reportingEnd(month, now, source === "gsc" ? 3 : 1);
  const endDate = onlyDay ?? latest;
  if (onlyDay && (!onlyDay.startsWith(month + "-") || onlyDay > latest)) throw new GoogleReadError("incomplete-day");
  if (!googleConfigured(source)) throw new GoogleReadError("configuration");
  if (endDate < startDate) throw new GoogleReadError("incomplete-day");
  const request: typeof fetch = (input, init) =>
    f(input, { ...init, signal: AbortSignal.timeout(12000), cache: "no-store", redirect: "error" });
  let token: string;
  try { token = await getAccessToken(request, now, source === "ga4" ? "analytics.readonly" : "webmasters.readonly"); }
  catch { throw new GoogleReadError("token"); }
  const url =
    source === "ga4"
      ? "https://analyticsdata.googleapis.com/v1beta/properties/" +
        process.env.BRIGHT_GA4_PROPERTY +
        ":runReport"
      : "https://www.googleapis.com/webmasters/v3/sites/" +
        encodeURIComponent(process.env.BRIGHT_GSC_SITE!) +
        "/searchAnalytics/query";
  async function query(body: unknown) {
    let r: Response;
    try { r = await request(url, {
      method: "POST",
      headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify(body),
    }); } catch { throw new GoogleReadError("provider-unavailable"); }
    if (!r.ok) throw new GoogleReadError(statusReason(r.status));
    let result; try { result = await r.json(); } catch { throw new GoogleReadError("invalid-report"); }
    if (!result || typeof result !== "object" || (result.rows != null && !Array.isArray(result.rows))) throw new GoogleReadError("invalid-report");
    if (
      result.metadata?.subjectToThresholding ||
      result.metadata?.dataLossFromOtherRow ||
      result.metadata?.samplingMetadatas?.length
    )
      throw new GoogleReadError("incomplete-report");
    if (source === "ga4" && result.metadata?.timeZone !== "America/Los_Angeles")
      throw new GoogleReadError("property-time-zone");
    return result.rows ?? [];
  }
  const metrics: Aggregate["metrics"] = {};
  if (source === "gsc") {
    const rows = await query({
      startDate,
      endDate,
      type: "web",
      dataState: "final",
      aggregationType: "byProperty",
    });
    if (rows.length !== 1) throw new GoogleReadError("missing-totals");
    metrics.clicks = rows[0].clicks;
    metrics.impressions = rows[0].impressions;
  } else {
    const events = feedFields.ga4.slice(3);
    const dateRanges = [{ startDate, endDate }];
    const [totals, counts] = await Promise.all([
      query({
        dateRanges,
        metrics: [{ name: "sessions" }, { name: "activeUsers" }, { name: "screenPageViews" }],
      }),
      query({
        dateRanges,
        dimensions: [{ name: "eventName" }],
        metrics: [{ name: "eventCount" }],
        dimensionFilter: {
          filter: { fieldName: "eventName", inListFilter: { values: events, caseSensitive: true } },
        },
      }),
    ]);
    const number = (v: unknown) => (typeof v === "string" && /^\d+$/.test(v) ? Number(v) : null);
    if (totals.length !== 1) throw new GoogleReadError("missing-totals");
    feedFields.ga4.slice(0, 3).forEach((key, i) => {
      metrics[key] = number(totals[0].metricValues?.[i]?.value);
    });
    for (const row of counts) {
      const name = row.dimensionValues?.[0]?.value;
      if (events.includes(name)) metrics[name] = number(row.metricValues?.[0]?.value);
    }
  }
  return aggregateSchema.parse({ source, through: endDate, metrics });
}
