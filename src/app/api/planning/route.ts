import { getHumanActor } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { json, apiError, readJson } from "@/lib/http";
import { record, submission, businessOptions } from "@/lib/planning";
import { z } from "zod";

export const dynamic = "force-dynamic";
const privateData = (data: unknown) => json(data, { headers: { "Cache-Control": "private,no-store" } });
const fields = "id,revision,recorded_at,payload";
export async function GET(req: Request) {
  if (!(await getHumanActor())) return apiError(401, "Operator required");
  const db = createAdminClient();
  const id = new URL(req.url).searchParams.get("history");
  if (id !== null) {
    if (!z.uuid().safeParse(id).success) return apiError(400, "Invalid record.");
    const rows = await db
      .from("bright_plans")
      .select(fields)
      .eq("id", id)
      .order("revision", { ascending: false })
      .limit(50);
    const data = record.array().safeParse(rows.data);
    return rows.error || !data.success
      ? apiError(503, "History unavailable.")
      : privateData({ history: data.data });
  }
  const [rows, meetings] = await Promise.all([
    db
      .from("bright_plans_latest")
      .select(fields, { count: "exact" })
      .order("recorded_at", { ascending: false })
      .limit(500),
    db
      .from("memories")
      .select("id,created_at,source,content", { count: "exact" })
      .or("source.eq.advisory-board,source.like.advisory-board:*")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  const data = record.array().safeParse(rows.data);
  return privateData({
    plans: rows.error || !data.success ? null : data.data,
    limited: (rows.count ?? 0) > 500,
    meetings: meetings.error ? null : meetings.data,
    meetingLimit: (meetings.count ?? 0) > 100,
  });
}
export async function POST(req: Request) {
  if (!(await getHumanActor())) return apiError(401, "Operator required");
  if (
    req.headers.get("sec-fetch-site") !== "same-origin" ||
    req.headers.get("content-type")?.split(";")[0] !== "application/json"
  )
    return apiError(403, "Same origin required.");
  const result = submission.safeParse(await readJson(req));
  if (!result.success) return apiError(400, "Check the record. " + result.error.issues[0].message);
  const { id, revision, payload } = result.data;
  const db = createAdminClient();
  if (revision) {
    const current = await db.from("bright_plans_latest").select(fields).eq("id", id).maybeSingle();
    if (current.error) return apiError(503, "Cannot check current revision.");
    const prev = record.safeParse(current.data);
    if (!prev.success || prev.data.revision !== revision)
      return apiError(409, "Stale revision. Reload before editing.");
    const p = prev.data.payload;
    if (
      p.kind !== payload.kind ||
      p.business !== payload.business ||
      p.sourceId !== payload.sourceId ||
      p.title !== payload.title
    )
      return apiError(409, "Keep the original title, business and source.");
  } else {
    if (!businessOptions([]).includes(payload.business)) {
      const brands = await db.from("brands").select("name");
      if (brands.error || !businessOptions((brands.data ?? []).map((b) => b.name)).includes(payload.business))
        return apiError(409, "Choose an existing business.");
    }
    if (payload.sourceId) {
      const source = await db.from("tasks").select("id").eq("id", payload.sourceId).maybeSingle();
      if (source.error || !source.data) return apiError(409, "Check the source task.");
    }
  }
  const next = { id, revision: revision + 1, payload };
  const saved = await db.from("bright_plans").insert(next).select(fields).single();
  if (saved.error?.code === "23505")
    return apiError(
      409,
      "This source, title or revision already exists. Reload and review the existing record.",
    );
  const checked = record.safeParse(saved.data);
  if (saved.error || !checked.success || checked.data.id !== id || checked.data.revision !== next.revision)
    return apiError(503, "Save unconfirmed. Check history before retrying.");
  return privateData({ entry: checked.data });
}
