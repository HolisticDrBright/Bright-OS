import { getHumanActor } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, json } from "@/lib/http";
import { groupJobs, systemHealth, type Job } from "@/components/hud/health";
export const dynamic = "force-dynamic";
export async function GET() {
  if (!(await getHumanActor())) return apiError(401, "Operator required");
  const db = createAdminClient();
  const [jobs, inbox, unsynced] = await Promise.all([
    db
      .from("bright_control")
      .select("slug,cadence,zone,paused,due_at,ran_at,outcome,success_at,policy,checked_at,report_at"),
    db.from("outreach_monitor").select("checked_at,details").eq("id", 1).maybeSingle(),
    db
      .from("tasks")
      .select("id", { head: true, count: "exact" })
      .like("obsidian_path", "Tasks/Relay-%")
      .is("frontmatter->>brightos_synced_at", null)
      .lt("updated_at", new Date(Date.now() - 600000).toISOString()),
  ]);
  if (jobs.error || inbox.error || unsynced.error) return apiError(503, "Operations unavailable");
  return json(
    {
      ...systemHealth(groupJobs(jobs.data as Job[]), inbox.data, Date.now()),
      pending: unsynced.count,
      asOf: Date.now(),
    },
    { headers: { "Cache-Control": "private,no-store" } },
  );
}
