import { getHumanActor } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, json } from "@/lib/http";
import { action } from "@/lib/performance/model";
import { readSummary, save, Stale } from "@/lib/performance/store";
export const dynamic = "force-dynamic";
export async function GET() {
  if (!(await getHumanActor())) return apiError(401, "Operator required");
  try {
    return json(await readSummary(createAdminClient()), { headers: { "Cache-Control": "private,no-store" } });
  } catch {
    return apiError(503, "Performance records unavailable. Check the migration and retry.");
  }
}
export async function POST(req: Request) {
  if (!(await getHumanActor())) return apiError(401, "Operator required");
  if (
    req.headers.get("sec-fetch-site") !== "same-origin" ||
    req.headers.get("content-type")?.split(";")[0] !== "application/json"
  )
    return apiError(403, "Same origin required");
  const raw = await req.text();
  if (raw.length > 8192) return apiError(413, "One aggregate at a time");
  const input = action.safeParse(
    await Promise.resolve()
      .then(() => JSON.parse(raw))
      .catch(() => null),
  );
  if (!input.success)
    return apiError(400, "Check fields and dates. Only confirmed, nonidentifying totals are accepted.");
  try {
    return json({ changed: await save(createAdminClient(), input.data) });
  } catch (e) {
    return e instanceof Stale
      ? apiError(
          409,
          "Check for a newer revision, a duplicate link or an ineligible source. Refresh and compare.",
        )
      : apiError(503, "Save unconfirmed. Refresh before retrying.");
  }
}
