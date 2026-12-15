import { it, expect } from "vitest";
import { boardChecks, forecast, hit, plan, type Experiment, type Opportunity } from "@/lib/planning";
import { matches, related, taskNote } from "@/lib/knowledge";
import { vaultIndex } from "@/lib/vault-index";
import { division, classify } from "@/watcher/instantly";
import { monitorIssue } from "@/components/hud/health";
import { mkdir, mkdtemp, rm, writeFile, symlink } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import type { TaskRow } from "@/types/db";
const today = "2026-12-15";
const common = {
  title: "Example",
  owner: "Codex",
  business: "Petwell",
  sourceId: null,
  next: "Review",
  due: today,
} as const;
const p: Opportunity = {
  ...common,
  kind: "opportunity",
  channel: "Referral",
  stage: "Qualified",
  expected: today,
  cents: 10001,
  chance: 50,
};
const t: Experiment = {
  ...common,
  kind: "experiment",
  stage: "Running",
  baseline: 15,
  target: 5,
  actual: null,
  evidence: null,
  measure: "Minutes",
  hypothesis: "Reduce delays",
  stop: "End after one week",
};
it("weights only complete active deals, with an inclusive PT date window and capped scenarios", () => {
  const rows = [
    p,
    { ...p, expected: "2027-01-13", chance: 100 },
    { ...p, chance: 0 },
    { ...p, chance: null },
    { ...p, stage: "Won" as const },
    { ...p, stage: "Closed" as const },
    { ...p, expected: "2027-01-14" },
    { ...p, expected: "2026-12-14" },
    t,
  ];
  expect(forecast(rows, today, 30, 10)).toMatchObject({
    gross: 30003,
    weighted: 15002,
    scenario: 17002,
    end: "2027-01-13",
    missing: 1,
    past: 1,
    later: 1,
    included: 3,
  });
  expect(forecast(rows, today, 30, -10).scenario).toBe(13001);
});
it("does not infer a result, handles lower and higher goals and requires evidence", () => {
  expect(hit(t)).toBeNull();
  expect(hit({ ...t, actual: 5 })).toBe(true);
  expect(hit({ ...t, actual: 6 })).toBe(false);
  expect(hit({ ...t, target: 18, actual: 19 })).toBe(true);
  expect(plan.safeParse({ ...t, stage: "Adopt" }).success).toBe(false);
  expect(plan.safeParse({ ...t, stage: "Proposed", actual: 15, evidence: "Window" }).success).toBe(false);
  expect(plan.safeParse({ ...t, stage: "Stop", actual: 0, evidence: "Week 2" }).success).toBe(true);
});
it("flags missed targets even if the operator chose to adopt and excludes stale closes", () => {
  const summary = boardChecks(
    [
      { ...t, stage: "Adopt", actual: 7, evidence: "Week 1" },
      { ...p, expected: "2026-12-01" },
      { ...p, chance: null, due: "2026-12-25" },
    ],
    today,
  );
  expect(summary.due).toHaveLength(1);
  expect(summary.expired).toHaveLength(1);
  expect(summary.missing).toHaveLength(1);
  expect(summary.below).toHaveLength(1);
});
it("matches DOI, PMID, path, words and receipt without asserting implementation", () => {
  const note = taskNote({
    title: "Search follow-up",
    status: "verified",
    obsidian_path: "Tasks/Relay-report-evidence-2026-12-15.md",
    frontmatter: { relay_text: "PMID 12345678 · 10.1234/example.5" },
  } as unknown as TaskRow);
  expect(note.status).toBe("Report");
  expect(matches(note, "EVIDENCE 12345678")).toBe(true);
  expect(related([note], "https://doi.org/10.1234/EXAMPLE.5")).toHaveLength(1);
  expect(related([note], "PMID:12345678")).toHaveLength(1);
  expect(related([note], "unrelated sales idea")).toHaveLength(0);
  expect(related([note], "Search follow up")).toHaveLength(1);
  expect(taskNote({ status: "verified", frontmatter: {} } as TaskRow).status).toBe("Reported complete");
});
it("limits vault access to dated regular files and keeps sales data out", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "ops-fixture-"));
  try {
    const vault = path.join(root, "Work", "BrightOS"),
      dir = path.join(vault, "Executive Briefings");
    await mkdir(dir, { recursive: true });
    await mkdir(path.join(vault, "Outreach"));
    await writeFile(path.join(dir, today + " Brief.md"), "Visible");
    await writeFile(path.join(dir, "Other.md"), "Hidden");
    await writeFile(path.join(vault, "Outreach", "Sales.md"), "Hidden");
    await symlink(path.join(vault, "Outreach", "Sales.md"), path.join(dir, today + " Link.md"));
    await symlink(path.join(vault, "Outreach"), path.join(vault, "Competitive Intelligence"), "dir");
    for (const r of [root, path.join(root, "Work")]) {
      const data = await vaultIndex(r);
      expect(data.notes).toHaveLength(1);
      expect(data.notes[0].body).toBe("Visible");
      expect(JSON.stringify(data)).not.toContain("Hidden");
      expect(data.sales[0].at).toBeTruthy();
      expect(data.warnings.length).toBeGreaterThan(0);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
it("separates owners from executives and flags a partial campaign list", () => {
  expect(division("Corp Wellness - Executives (C)", "c")).toBe("Executive Wellness");
  expect(division("Corp Wellness - Owners & HR (A+B)", "b")).toBe("Corporate Wellness");
  expect(classify({ body: { text: "No, thanks\n  > interested in pricing?" } })).toBe("Declined");
  expect(classify({ body: { text: "please opt-out\nPricing" } })).toContain("Opt-out");
  expect(classify({ subject: "Automatic response", body: { text: "interested" } })).toContain("Automated");
  expect(classify({ body: { text: "\n  On Monday wrote: pricing" } })).toBe("Needs review");
  const now = Date.now();
  expect(
    monitorIssue(
      {
        checked_at: new Date(now).toISOString(),
        details: {
          "Bright Digital": "1 campaigns checked",
          "Corporate Wellness": "1 campaigns checked",
          "Executive Wellness": "1 campaigns checked",
          coverage: "Truncated",
        },
      },
      now,
    ),
  ).toContain("Incomplete");
});
