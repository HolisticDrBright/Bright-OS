import type { TaskRow } from "@/types/db";
import { isReport, relayState, role, reportStream } from "./relay";
import { active, hit, type PlanningData } from "./planning";
export type Note = {
  title: string;
  body: string;
  path: string;
  at: string;
  kind: string;
  owner: string;
  status: string;
  task?: TaskRow;
};
export type Archive = { notes: Note[]; warnings: string[]; sales: { name: string; at: string | null }[] };
export function taskNote(t: TaskRow): Note {
  const fm = t.frontmatter ?? {};
  const closed = ["verified", "shipped"].includes(t.status);
  const verified =
    closed &&
    fm.relay_verification &&
    fm.relay_reviewed_at &&
    fm.relay_result &&
    role(fm.relay_to) &&
    role(fm.relay_to) === role(fm.relay_ack_by) &&
    fm.relay_ack_at;
  const state = isReport(t)
    ? "Report"
    : verified
      ? "Verified by supervisor"
      : closed
        ? "Reported complete"
        : fm.relay_to
          ? relayState(t)
          : t.status;
  const body = [
    fm.relay_text,
    typeof fm.relay_criteria === "string" ? "Criteria · " + fm.relay_criteria : "",
    typeof fm.relay_feedback === "string" ? "Revision requested · " + fm.relay_feedback : "",
    typeof fm.relay_result === "string"
      ? "Result · " + String(fm.relay_result_at ?? "undated") + " · " + fm.relay_result
      : "",
    typeof fm.relay_verification === "string"
      ? "Review · " + String(fm.relay_reviewed_at ?? "undated") + " · " + fm.relay_verification
      : "",
  ]
    .filter((x) => typeof x === "string" && x)
    .join("\n");
  return {
    title: t.title,
    body,
    path: t.obsidian_path || "tasks/" + t.id,
    at: t.updated_at,
    kind: reportStream(t) || "Work",
    owner: role(fm.relay_to) || "Unassigned",
    status: state,
    task: t,
  };
}
export function planNotes(data?: PlanningData): Note[] {
  const work = (data?.plans ?? []).map(({ id, payload: p, recorded_at }) => ({
    title: p.title,
    body: [
      p.business,
      p.next,
      ...(p.kind === "experiment"
        ? [
            p.hypothesis,
            p.measure,
            "Baseline " + p.baseline + " · Target " + p.target,
            p.actual !== null
              ? "Observed " + p.actual + " · " + (hit(p) ? "Target met" : "Below goal")
              : "No observation",
            p.evidence,
            p.stop,
          ]
        : [p.channel]),
    ].join("\n"),
    path: "bright_plans/" + id,
    at: recorded_at,
    kind: p.kind,
    owner: p.owner,
    status: p.stage + (active(p) ? " · open" : ""),
  }));
  const meetings = (data?.meetings ?? []).map((m) => ({
    title: m.source === "advisory-board" ? m.content.split("\n")[0] : "Board update",
    body: m.content,
    path: "memories/" + m.id,
    kind: "Advisory",
    owner: "Dr. Bright",
    status: m.source === "advisory-board" ? "Advice" : "Reported outcome",
    at: m.created_at,
  }));
  return [...work, ...meetings];
}
const tokens = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKC")
    .match(/[\p{L}\p{N}]+/gu) ?? [];
export function matches(n: Note, q: string) {
  const text = [n.title, n.body, n.kind, n.owner, n.path, n.status, n.at]
    .join(" ")
    .toLowerCase()
    .normalize("NFKC");
  return q
    .trim()
    .toLowerCase()
    .normalize("NFKC")
    .split(/\s+/)
    .every((word) => text.includes(word));
}
export function related(notes: Note[], input: string) {
  const words = [
    ...new Set(
      tokens(input).filter(
        (w) =>
          w.length >= 3 &&
          ![
            "the",
            "and",
            "for",
            "with",
            "review",
            "check",
            "report",
            "bright",
            "update",
            "test",
            "from",
            "this",
          ].includes(w),
      ),
    ),
  ];
  const refs =
    input
      .match(/\b(?:10\.\d{4,9}\/[-._;()/:a-z0-9]+|(?:pmid[:\s]+|pubmed\.ncbi\.nlm\.nih\.gov\/)\d+)/gi)
      ?.map((s) =>
        s
          .toLowerCase()
          .replace(/^(pmid[:\s]+|pubmed\.ncbi\.nlm\.nih\.gov\/)/, "")
          .replace(/[.,;]+$/, ""),
      ) ?? [];
  if (input.trim().length < 4) return [];
  return notes
    .map((n) => {
      const combined = (n.title + " " + n.body).toLowerCase();
      const have = new Set(tokens(combined));
      const score = refs.some((x) => combined.includes(x))
        ? 3
        : tokens(n.title).join(" ") === tokens(input).join(" ")
          ? 2
          : words.length
            ? words.filter((w) => have.has(w)).length / words.length
            : 0;
      return { n, score };
    })
    .filter((x) => x.score >= 0.65)
    .sort((a, b) => b.score - a.score || b.n.at.localeCompare(a.n.at))
    .slice(0, 4)
    .map((x) => x.n);
}
