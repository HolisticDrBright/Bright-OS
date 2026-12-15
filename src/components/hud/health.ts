export type Job = {
  slug: string;
  title: string;
  owner: string;
  cadence: string;
  zone: string;
  starts: string;
  at_time: string;
  paused: boolean;
  policy: string;
  checked_at: string;
  next_at: string | null;
  due_at: string | null;
  success_at: string | null;
  ran_at: string | null;
  outcome: string | null;
  latest_report: string | null;
  report_at: string | null;
  outputs?: Job[];
};
const hour = 3600000;
const stamp = (v: string | null) => (v ? Date.parse(v) : NaN);
function receiptStatus(j: Job, now: number) {
  if (j.outcome === "failed") return "Failed";
  if (j.outcome === "partial") return "Partial";
  const due = stamp(j.due_at),
    ran = stamp(j.ran_at);
  const missing = Number.isFinite(due) && (!Number.isFinite(ran) || ran < due - hour / 2);
  if (j.slug?.startsWith("inbox-") && (missing || !j.ran_at)) return "Read-only · check Cowork";
  if (j.policy?.startsWith("Provider only") && (missing || !j.ran_at)) return "Provider only";
  if (missing) return now - due > hour ? "Receipt overdue" : "Awaiting receipt";
  if (j.outcome === "in_progress") return now - ran > hour ? "Receipt overdue" : "Running";
  if (j.success_at && j.ran_at) return "Successful";
  return j.due_at ? "Awaiting receipt" : "Scheduled";
}
export function health(j: Job, now: number): string {
  if (j.paused) return j.cadence === "Once" && j.success_at ? "Finished" : "Paused";
  const states: string[] = (j.outputs?.length ? j.outputs : [j]).map((o) => receiptStatus(o, now));
  return (
    [
      "Failed",
      "Partial",
      "Receipt overdue",
      "Read-only · check Cowork",
      "Provider only",
      "Running",
      "Awaiting receipt",
      "Scheduled",
      "Successful",
    ].find((x) => states.includes(x)) ?? "Unknown"
  );
}
export function needsAttention(j: Job, now: number) {
  return ["Failed", "Partial", "Receipt overdue"].includes(health(j, now));
}

// Existing receipts keep their original keys after scheduler consolidation.
// A previous run of the old independent schedule cannot validate a new parent.
export function groupJobs(jobs: Job[]) {
  return jobs.map((j) => {
    const due = stamp(j.due_at);
    const firstFriday =
      j.due_at &&
      Number(new Intl.DateTimeFormat("en-US", { day: "numeric", timeZone: j.zone }).format(due)) <= 7;
    const childKey =
      j.slug === "evidence"
        ? "discovery"
        : j.slug === "media-pitches"
          ? "growth"
          : j.slug === "ops" && firstFriday
            ? "review"
            : null;
    const child = jobs.find((x) => x.slug === childKey && x.paused);
    if (!child || j.paused || !j.due_at || due < Date.parse("2026-12-15T08:00:00Z")) return j;
    const current = stamp(child.ran_at) >= due - hour / 2;
    const output = {
      ...child,
      paused: false,
      due_at: j.due_at,
      ran_at: current ? child.ran_at : null,
      outcome: current ? child.outcome : null,
      success_at: stamp(child.success_at) >= due - hour / 2 ? child.success_at : null,
    };
    const outputs = j.slug === "media-pitches" ? [output] : [j, output];
    const latest = [...outputs].sort((a, b) => (stamp(b.report_at) || 0) - (stamp(a.report_at) || 0))[0];
    const groupSuccess = outputs.every((x) => stamp(x.success_at) >= due - hour / 2)
      ? outputs
          .map((x) => x.success_at!)
          .sort()
          .at(-1)!
      : null;
    return {
      ...j,
      outputs,
      success_at: groupSuccess,
      latest_report: latest.latest_report,
      report_at: latest.report_at,
    };
  });
}

export type Monitor = { checked_at: string; details: Record<string, string> };
export function monitorIssue(m: Monitor | null | undefined, now: number) {
  if (!m || !Number.isFinite(stamp(m.checked_at))) return "No inbox check";
  if (now - stamp(m.checked_at) > hour || stamp(m.checked_at) > now + 60000) return "Stale inbox check";
  if (
    m.details?.coverage || m.details?.error || !["Corporate Wellness", "Executive Wellness", "Bright Digital"].every((name) =>
      /^[1-9]\d* campaigns? checked$/i.test(m.details?.[name] ?? ""),
    )
  )
    return "Incomplete inbox check";
  return null;
}
export function systemHealth(jobs: Job[], m: Monitor | null, now: number) {
  const active = jobs.filter((j) => !j.paused);
  const alerts = active.filter((j) => needsAttention(j, now)).length;
  const unverified = active.filter(
    (j) => !needsAttention(j, now) && !["Successful", "Scheduled", "Running"].includes(health(j, now)),
  ).length;
  const inventoryStale = active.some((j) => !j.checked_at || now - stamp(j.checked_at) > 7 * 24 * hour);
  return { active: active.length, alerts, unverified, inventoryStale, inbox: monitorIssue(m, now) };
}
