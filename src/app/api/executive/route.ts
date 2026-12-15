import { todayPT } from "@/lib/business-metrics";
import { readMonth } from "@/lib/business-store";
import { rollup } from "@/components/hud/business";
import { groupJobs } from "@/components/hud/health";
import { getHumanActor } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { json, apiError } from "@/lib/http";
import type { Finding, Snapshot } from "@/components/hud/executiveData";
export const dynamic = "force-dynamic";
export async function GET() {
  if (!(await getHumanActor())) return apiError(401, "Operator required");
  const db = createAdminClient(),
    now = new Date();
  const since = new Date(+now - 604800000).toISOString();
  const month = todayPT(now).slice(0, 7);
  const [jobs, tasks, people, decisions, brands, manual, cost, reports, shared] = await Promise.all([
    db.from("bright_control").select("*").order("next_at"),
    db
      .from("tasks")
      .select("id,title,status,due_at,agent_id,brand_id,obsidian_path,frontmatter,created_at,updated_at", {
        count: "exact",
      })
      .or("obsidian_path.is.null,obsidian_path.not.ilike.Tasks/Relay-report-*")
      .order("updated_at", { ascending: false })
      .limit(500),
    db.from("agents").select("id,name"),
    db.from("decisions").select("title,task_id,created_at").in("status", ["pending","discuss"]).order("created_at"),
    db.from("brands").select("id,name,revenue_wtd,spend_wtd").order("name"),
    db.from("bright_manual_reports").select("*").order("ran_at", { ascending: false }).limit(1),
    db
      .from("agent_sessions")
      .select("cost_usd", { count: "exact" })
      .gte("started_at", since)
      .lte("started_at", now.toISOString())
      .limit(1000),
    db
      .from("tasks")
      .select("obsidian_path,frontmatter,created_at")
      .ilike("obsidian_path", "Tasks/Relay-report-%")
      .order("created_at", { ascending: false })
      .limit(300),
    readMonth(db, month).catch(() => null),
  ]);
  if (
    reports.error ||
    jobs.error ||
    tasks.error ||
    people.error ||
    decisions.error ||
    brands.error ||
    manual.error ||
    cost.error
  )
    return apiError(503, "Incomplete executive snapshot");
  const findings: Finding[] = manual.data.map((m) => ({
    owner: "Cowork",
    title: "Manual setup · " + m.outcome,
    at: m.ran_at,
    body: m.report,
  }));
  const schedule = groupJobs(jobs.data);
  for (const j of schedule.filter((j) => !j.paused)) {
    const relay = reports.data.find(
      (t) => t.obsidian_path?.startsWith("Tasks/Relay-report-" + j.slug + "-") && t.frontmatter?.relay_text,
    );
    const newer = relay && (!j.report_at || Date.parse(relay.created_at) > Date.parse(j.report_at));
    const body = newer ? relay.frontmatter.relay_text : j.latest_report;
    if (body)
      findings.push({
        owner: j.owner,
        title:
          j.slug === "bds" ? "Bright Digital leads" : j.slug === "grants" ? "Grant opportunities" : j.title,
        at: newer ? relay.created_at : j.report_at,
        body: String(body).slice(0, 12000),
      });
  }
  findings.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const totals = rollup(shared?.manual?.payload.rows ?? []);
  const business = shared
    ? {
        month,
        reported: totals.count,
        net: totals.net,
        feeds: shared.feeds.length,
        at: shared.manual?.recorded_at ?? null,
      }
    : null;
  const snapshot: Snapshot = {
    now: now.toISOString(),
    business,
    jobs: schedule,
    tasks: tasks.data.map((t) => ({
      ...t,
      frontmatter: {
        relay_to: t.frontmatter?.relay_to,
        brightos_synced_at: t.frontmatter?.brightos_synced_at,
        relay_ack_by: t.frontmatter?.relay_ack_by,
        relay_ack_at: t.frontmatter?.relay_ack_at,
        relay_result: !!t.frontmatter?.relay_result,
        category: t.frontmatter?.category,
        opportunity: t.frontmatter?.opportunity,
      },
    })),
    people: people.data,
    decisions: decisions.data,
    brands: brands.data,
    findings,
    count: cost.count ?? cost.data.length,
    limited: (tasks.count ?? 0) > tasks.data.length,
    metered:
      cost.data.length && cost.count === cost.data.length && cost.data.every((c) => c.cost_usd != null)
        ? cost.data.reduce((s, c) => s + Number(c.cost_usd), 0)
        : null,
  };
  return json(snapshot, { headers: { "Cache-Control": "private, no-store" } });
}
