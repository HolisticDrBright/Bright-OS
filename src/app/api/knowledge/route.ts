import { getHumanActor } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { json, apiError } from "@/lib/http";
import { vaultIndex } from "@/lib/vault-index";
export const dynamic = "force-dynamic";
export async function GET() {
  if (!(await getHumanActor())) return apiError(401, "Operator required");
  const db = createAdminClient();
  const [archive, runs, manual, decisions] = await Promise.all([
    vaultIndex(),
    db
      .from("bright_runs")
      .select("slug,ran_at,outcome,report")
      .order("ran_at", { ascending: false })
      .limit(200),
    db
      .from("bright_manual_reports")
      .select("ran_at,outcome,report")
      .order("ran_at", { ascending: false })
      .limit(50),
    db
      .from("decisions")
      .select("id,title,status,decided_at,impact_note")
      .in("status", ["approved", "rejected"])
      .order("decided_at", { ascending: false })
      .limit(100),
  ]);
  if (runs.error) archive.warnings.push("Run receipts unavailable.");
  if (manual.error) archive.warnings.push("Manual reports unavailable.");
  if (decisions.error) archive.warnings.push("Decision history unavailable.");
  for (const r of runs.data ?? [])
    archive.notes.push({
      title: r.slug + " run",
      at: r.ran_at,
      body: r.report || "",
      kind: "Receipt",
      status: r.outcome,
      path: "bright_runs/" + r.slug + "/" + r.ran_at,
      owner: "Scheduler",
    });
  for (const m of manual.data ?? [])
    archive.notes.push({
      title: "Manual report",
      body: m.report,
      at: m.ran_at,
      kind: "Receipt",
      status: m.outcome,
      path: "bright_manual_reports/" + m.ran_at,
      owner: "Cowork",
    });
  for (const d of decisions.data ?? [])
    if (d.decided_at)
      archive.notes.push({
        title: d.title,
        body: d.impact_note || "",
        at: d.decided_at,
        kind: "Decision",
        status: d.status,
        path: "decisions/" + d.id,
        owner: "Dr. Bright",
      });
  return json(archive, { headers: { "Cache-Control": "private,no-store" } });
}
