import { getHumanActor } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, json } from "@/lib/http";
import { unpack } from "@/lib/sales/store";
import { localSales } from "@/lib/sales/local";
import type { SalesDashboard } from "@/lib/sales/model";

export const dynamic = "force-dynamic";
export async function GET() {
  if (!(await getHumanActor())) return apiError(401, "Operator required");
  const db = createAdminClient();
  const [latest, totals, inbox, job, local] = await Promise.all([
    db.from("bright_sales_latest").select("source,attempted,success,as_of,issue,metrics"),
    db.from("bright_sales_outcomes").select("division,pending,positive,optouts,booked,won,cents"),
    db.from("outreach_monitor").select("checked_at,details").eq("id", 1).maybeSingle(),
    db
      .from("bright_control")
      .select("next_at,success_at,outcome,paused")
      .eq("slug", "sales-research")
      .maybeSingle(),
    localSales().health(),
  ]);
  const data: SalesDashboard = {
    feeds: unpack(latest.data ?? []),
    storageError: !!latest.error,
    outcomes: totals.error || totals.data?.length !== 3 ? null : totals.data,
    monitor: inbox.error ? null : inbox.data,
    schedule: job.error ? null : job.data,
    ...local,
  };
  return json(data, { headers: { "Cache-Control": "private, no-store" } });
}
