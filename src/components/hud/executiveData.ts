import { isReport, staleRelay } from "@/lib/relay";
import { health, type Job } from "./health";
export type Work = {
  id: string;
  title: string;
  status: string;
  due_at: string | null;
  agent_id: string | null;
  brand_id: string | null;
  obsidian_path: string | null;
  frontmatter: Record<string, unknown>;
  updated_at: string;
};
export type Finding = { owner: string; title: string; at: string; body: string };
export type Snapshot = {
  now: string;
  jobs: Job[];
  tasks: Work[];
  people: { id: string; name: string }[];
  decisions: { title: string; task_id: string | null; created_at: string }[];
  brands: { id: string; name: string; revenue_wtd: number | null; spend_wtd: number | null }[];
  business?: { month: string; reported: number; net: number | null; feeds: number; at: string | null } | null;
  findings: Finding[];
  metered: number | null;
  count: number;
  limited: boolean;
};
export const subscription = (300 * 12) / 52;
export type Recommendation = {title:string;reason:string;target:"performance"|"sales"|"pipeline";rank:number};
export function summarize(d: Snapshot, extra: Recommendation[] = []) {
  const now = Date.parse(d.now);
  const owner = (t: Work) =>
    d.people.find((p) => p.id === t.agent_id)?.name || String(t.frontmatter?.relay_to || "Unassigned");
  const due = (t: Work) => (t.due_at ? Date.parse(t.due_at) : Infinity);
  const reports = isReport;
  const open = d.tasks
    .filter((t) => !["verified", "shipped"].includes(t.status) && !reports(t))
    .sort((a, b) => due(a) - due(b));
  const incidents = d.jobs.filter(
    (j) => !j.paused && ["Partial", "Failed", "Receipt overdue"].includes(health(j, now)),
  );
  const items: {
    title: string;
    reason: string;
    target: "command" | "control" | "board" | "analytics" | Recommendation["target"];
    rank: number;
  }[] = [];
  for (const a of d.decisions)
    items.push({ title: a.title, reason: "Decision requested", target: "command", rank: 1 });
  for (const t of open) {
    if (d.decisions.some((a) => a.task_id === t.id)) continue;
    const late = due(t) < now,
      waiting = staleRelay(t, now);
    items.push({
      title: t.title,
      reason:
        owner(t) +
        " · " +
        (late ? "Past due" : waiting ? "No acknowledgment after 24h" : t.status.replaceAll("_", " ")),
      target: waiting ? "analytics" : "board",
      rank:
        t.status === "failed"
          ? 0
          : late
            ? 2
            : waiting
              ? 3
              : t.status === "awaiting_approval"
                ? 3
                : due(t) < now + 86400000
                  ? 4
                  : 8,
    });
  }
  for (const j of incidents)
    items.push({
      title: j.title,
      reason: j.owner + " · " + health(j, now),
      target: "control",
      rank: j.outcome === "failed" ? 0 : 5,
    });
  for (const j of d.jobs.filter(
    (j) => !j.paused && /blocked|duplicate/i.test(j.policy) && !incidents.includes(j),
  ))
    items.push({ title: j.title, reason: j.policy, target: "control", rank: 6 });
  const leads = d.findings.filter(
    (f) => f.title === "Bright Digital leads" || f.title === "Grant opportunities",
  );
  const opportunities = open.filter(
    (t) => t.frontmatter?.opportunity === true || t.frontmatter?.category === "opportunity",
  );
  const priorities = [...extra,...items].sort((a, b) => a.rank - b.rank).slice(0, 5);
  return {
    owner,
    open,
    priorities,
    incidents,
    leads,
    opportunities,
    engineering: open.filter((t) => /^(codex|chatgpt)$/i.test(owner(t))),
    va: open.filter((t) => /^(alyssa|va\b)/i.test(owner(t))),
    done: d.tasks.filter(
      (t) =>
        !reports(t) &&
        /^(codex|chatgpt)$/i.test(owner(t)) &&
        ["verified", "shipped"].includes(t.status) &&
        Date.parse(t.updated_at) > now - 604800000,
    ).length,
  };
}
export function suggest(t: Work, owner: string) {
  if (owner !== "Unassigned") {
    if (/^(codex|chatgpt)$/i.test(owner)) return "Codex";
    if (/^(cowork|claude)$/i.test(owner)) return "Cowork";
    if (/^(va|alyssa)/i.test(owner)) return "Alyssa";
    return /^dr\. bright$/i.test(owner) ? "Dr. Bright" : owner;
  }
  if (t.status === "awaiting_approval" || /approve|clinical|payment|contract|publish|deploy/i.test(t.title))
    return "Dr. Bright";
  if (/fix|code|bug|test|api\b|database|seo|engineering/i.test(t.title)) return "Codex";
  if (/research|draft|review|analysis|brief|content/i.test(t.title)) return "Cowork";
  if (/coordinate|schedule|book |organize/i.test(t.title)) return "Alyssa";
  return "Dr. Bright";
}
