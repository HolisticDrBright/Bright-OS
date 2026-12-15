import { getHumanActor } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, json, readJson } from "@/lib/http";
import { appendSnapshot, Conflict, readMonth } from "@/lib/business-store";
import { monthSchema, submission } from "@/lib/business-metrics";
import { googleConfigured, readGoogle } from "@/lib/business-google";
import { chooseGrowthSnapshot, GROWTH_PREFIX } from "@/lib/website-growth";

export const dynamic = "force-dynamic";
const privateData = (data: unknown) => json(data, { headers: { "Cache-Control": "private,no-store" } });

export async function GET(req: Request) {
  if (!(await getHumanActor())) return apiError(401, "Operator required");
  const month = monthSchema.safeParse(new URL(req.url).searchParams.get("month"));
  if (!month.success) return apiError(400, "Select a valid month.");
  const db = createAdminClient();
  const [shared, ghl, seo, manual] = await Promise.all([
    readMonth(db, month.data).catch(() => null),
    db
      .from("heartbeat_events")
      .select("ts,total:meta->waitlist_total")
      .eq("source", "GHL")
      .order("ts", { ascending: false })
      .limit(1)
      .maybeSingle(),
    db
      .from("bright_runs")
      .select("ran_at,report")
      .eq("slug", "seo")
      .eq("outcome", "completed")
      .order("ran_at", { ascending: false })
      .limit(10),
    db
      .from("bright_manual_reports")
      .select("ran_at,report")
      .like("report", GROWTH_PREFIX + "%")
      .eq("outcome", "completed")
      .order("ran_at", { ascending: false })
      .limit(10),
  ]);
  const total = ghl.data?.total;
  return privateData({
    shared,
    configured: { ga4: googleConfigured("ga4"), gsc: googleConfigured("gsc") },
    waitlist:
      ghl.data && typeof total === "number" && Number.isSafeInteger(total) && total >= 0
        ? { at: ghl.data.ts, total }
        : null,
    scorecard: chooseGrowthSnapshot([...(seo.data ?? []), ...(manual.data ?? [])]),
    seoAt: seo.data?.[0]?.ran_at ?? null,
    partial: Boolean(ghl.error || seo.error || manual.error),
  });
}

export async function POST(req: Request) {
  if (!(await getHumanActor())) return apiError(401, "Operator required");
  if (
    req.headers.get("sec-fetch-site") !== "same-origin" ||
    req.headers.get("content-type")?.split(";")[0] !== "application/json"
  )
    return apiError(403, "Same origin required");
  const submissionBody = submission.safeParse(await readJson(req));
  if (!submissionBody.success) return apiError(400, "Check reporting date and aggregate fields.");
  const input = submissionBody.data;
  if (input.kind === "aggregate" && input.payload.through.slice(0, 7) !== input.month)
    return apiError(400, "Wrong reporting month.");
  try {
    const payload = input.kind === "google" ? await readGoogle(input.source, input.month) : input.payload;
    const origin = input.kind === "google" ? "google" : input.kind === "aggregate" ? "import" : "operator";
    return privateData(
      await appendSnapshot(createAdminClient(), input.month, payload, input.revision, origin),
    );
  } catch (e) {
    if (e instanceof Conflict) return apiError(409, "Newer data exists. Reload and compare before saving.");
    return apiError(
      503,
      "Save unconfirmed. Check the shared store, reporting period and source configuration. Reload before retrying.",
    );
  }
}
