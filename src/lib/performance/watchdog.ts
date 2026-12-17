import type { SupabaseClient } from "@supabase/supabase-js";
import { health, groupJobs, monitorIssue, type Job } from "@/components/hud/health";
import { checkBrief } from "@/watcher/cowork";
import { todayPT } from "../business-metrics";
import { role, isReport } from "../relay";
import { localSales } from "../sales/local";
import { sources, state, relayState } from "../sales/model";
import { unpack } from "../sales/store";
import { concern, type Coverage } from "./model";

export function inspectRelay(
  t: {
    status: string;
    created_at: string;
    due_at: string | null;
    obsidian_path: string | null;
    frontmatter: Record<string, unknown>;
  },
  now: number,
) {
  const f = t.frontmatter ?? {};
  if (isReport(t) || !role(f.relay_to)) return "skip";
  const start = Date.parse(t.created_at),
    ack = Date.parse(String(f.relay_ack_at)),
    result = Date.parse(String(f.relay_result_at)),
    review = Date.parse(String(f.relay_reviewed_at));
  const valid = (x: number) => Number.isFinite(x) && x >= start - 60000 && x <= now + 60000;
  const confirmed = valid(ack) && role(f.relay_ack_by) === role(f.relay_to);
  const evidence =
    confirmed &&
    typeof f.relay_result === "string" &&
    f.relay_result.trim() &&
    valid(result) &&
    result >= ack;
  if (["verified", "shipped"].includes(t.status))
    return evidence && valid(review) && review >= result && String(f.relay_verification ?? "").trim()
      ? "verified"
      : "unverified";
  if (f.obsidian_deleted || t.status === "failed") return "late";
  if (evidence) return "review";
  if (t.due_at && Date.parse(t.due_at) < now) return "late";
  if (!f.brightos_synced_at && now - start > 600000) return "late";
  if (!confirmed && now - start > 86400000) return "late";
  return confirmed ? "acknowledged" : "pending";
}
export function runStatus(job: Job, now: number): string {
  if (job.outputs?.length) {
    const statuses = job.outputs.map((j) => runStatus(j, now));
    return statuses.find((s) => concern(s)) ?? health(job, now);
  }
  const status = health(job, now),
    due = Date.parse(job.due_at ?? ""),
    ran = Date.parse(job.ran_at ?? "");
  if (!Number.isFinite(ran) && job.outcome) return "Latest run unverified";
  if (ran > now + 60000) return "Check clock";
  if (["Partial", "Failed"].includes(status) && ran >= due - 1800000) return status;
  if (Number.isFinite(due) && now > due + 3600000 && (!Number.isFinite(ran) || ran < due - 1800000)) {
    if (job.policy?.startsWith("Provider only") || job.slug.startsWith("inbox-"))
      return "Provider evidence missing";
    return "Receipt overdue";
  }
  if (status === "Successful" && (!Number.isFinite(ran) || Date.parse(job.success_at ?? "") < ran - 1000))
    return "Latest run unverified";
  return status;
}

export async function watch(
  db: SupabaseClient,
  now = Date.now(),
  root = process.env.OBSIDIAN_VAULT_PATH,
): Promise<Coverage> {
  const [jobs, relays, inbox, sales, local] = await Promise.all([
    db
      .from("bright_control")
      .select("slug,title,owner,paused,cadence,zone,policy,due_at,next_at,ran_at,success_at,outcome"),
    db
      .from("tasks")
      .select("status,created_at,due_at,obsidian_path,frontmatter", { count: "exact" })
      .ilike("obsidian_path", "Tasks/Relay-%")
      .not("obsidian_path", "ilike", "Tasks/Relay-report-%")
      .order("created_at", { ascending: false })
      .limit(500),
    db.from("outreach_monitor").select("checked_at,details").eq("id", 1).maybeSingle(),
    db.from("bright_sales_latest").select("source,attempted,success,as_of,issue,metrics"),
    localSales(root).health(),
  ]);
  const gaps: string[] = [];
  if (jobs.error || !jobs.data?.length) gaps.push("Schedule inventory");
  if (relays.error || !relays.data || relays.count == null || relays.count > relays.data.length)
    gaps.push("Handoff history");
  if (inbox.error) gaps.push("Inbox");
  if (sales.error) gaps.push("Sales");
  const schedule = groupJobs((jobs.data ?? []) as Job[]).filter((j) => !j.paused);
  const brief = schedule.find((j) => j.slug === "briefing");
  let briefOk: boolean | null = null;
  if (brief?.due_at && root) {
    const day = todayPT(new Date(brief.due_at));
    briefOk = await checkBrief(root, "BrightOS/Executive Briefings/" + day + " Morning Brief.md", day).then(
      () => true,
      () => false,
    );
  }
  const readings = unpack(sales.data ?? []);
  const states = relays.data?.map((x) => inspectRelay(x, now));
  const count = (key: string) =>
    gaps.includes("Handoff history") ? null : (states?.filter((x) => x === key).length ?? null);
  return {
    campaigns: readings.campaigns,
    jobs: schedule.map((j) => ({
      slug: j.slug,
      owner: j.owner,
      title: j.title,
      status:
        j.slug === "briefing" && briefOk === false && runStatus(j, now) === "Successful"
          ? "Output missing"
          : runStatus(j, now),
      due: j.due_at,
      success: j.success_at,
      at: j.ran_at,
      next: j.next_at,
    })),
    verified: count("verified"),
    acknowledged: count("acknowledged"),
    overdue: count("late"),
    pending: count("pending"),
    unverified: count("unverified"),
    review: count("review"),
    sourceIssues: sales.error ? null : sources.filter((k) => state(readings[k], k, now) !== "Checked").length,
    relay: root ? relayState(local.relay, now) === "Recent heartbeat" : null,
    inbox: inbox.error ? null : !monitorIssue(inbox.data, now),
    brief: briefOk,
    gaps,
  };
}
