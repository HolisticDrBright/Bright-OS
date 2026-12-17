import { getHumanActor } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, json } from "@/lib/http";
import { groupJobs, systemHealth, type Job } from "@/components/hud/health";
import { sources, state, relayState } from "@/lib/sales/model";
import { localSales } from "@/lib/sales/local";
import { unpack } from "@/lib/sales/store";
export const dynamic = "force-dynamic";
export async function GET() {
  if (!(await getHumanActor())) return apiError(401, "Operator required");
  const db = createAdminClient();
  const pending = (category: string) =>
    db
      .from("outreach_review")
      .select("thread_key", { count: "exact", head: true })
      .is("reviewed_at", null)
      .like("category", category);
  const [jobs, inbox, unsynced, optouts, interest, review, sales, local, pulse] = await Promise.all([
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
    pending("Opt-out%"),
    pending("Possible interest"),
    pending("Needs review"),
    db.from("bright_sales_latest").select("source,attempted,success,as_of,issue,metrics"),
    localSales().health(),
    db.from("bright_pulses").select("checked_at,rejected,ghl,google,overdue_relays,brief_ok,schedule_issues").order("checked_at",{ascending:false}).limit(1).maybeSingle(),
  ]);
  if (jobs.error || inbox.error || unsynced.error) return apiError(503, "Operations unavailable");
  const readings = unpack(sales.data ?? []);
  const gaps = sources.filter((k) => state(readings[k], k, Date.now()) !== "Checked").length;
  const relay = relayState(local.relay, Date.now());
  return json(
    {
      ...systemHealth(groupJobs(jobs.data as Job[]), inbox.data, Date.now()),
      pending: unsynced.count,
      watchdog: pulse.error ? null : pulse.data,
      sales: sales.error ? null : { gaps, relay, held: readings.hold.value?.waiting ?? null },
      outreach: [optouts, interest, review].some((r) => r.error || r.count == null)
        ? null
        : { optouts: optouts.count, interest: interest.count, review: review.count },
      asOf: Date.now(),
    },
    { headers: { "Cache-Control": "private,no-store" } },
  );
}
