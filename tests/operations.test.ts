import { it, expect } from "vitest";
import { groupJobs, health, monitorIssue, systemHealth, type Job } from "@/components/hud/health";
import { isReport, reportStream, role, staleRelay, relayState } from "@/lib/relay";
import { renderCommandBoard } from "@/lib/obsidian";
import type { TaskRow } from "@/types/db";

const due = "2026-12-16T16:35:00Z";
const now = Date.parse(due) + 3600001;
const task = {
  slug: "evidence",
  zone: "America/Los_Angeles",
  checked_at: due,
  due_at: due,
  ran_at: due,
  outcome: "completed",
  success_at: due,
} as Job;
const ready = {
  checked_at: due,
  details: {
    "Bright Digital": "3 campaigns checked",
    "Corporate Wellness": "3 campaigns checked",
    "Executive Wellness": "2 campaigns checked",
  },
};

it("shows failures even for read-only slots and keeps inventory separate from receipts", () => {
  expect(health({ ...task, slug: "inbox-am", outcome: "failed" }, now)).toBe("Failed");
  expect(health({ ...task, slug: "inbox-pm", outcome: "partial" }, now)).toBe("Partial");
  expect(health({ ...task, slug: "inbox-pm", ran_at: null }, now)).toBe("Read-only · check Cowork");
  expect(health({ ...task, policy: "Provider only · audit", ran_at: null }, now)).toBe("Provider only");
  expect(health({ ...task, outcome: "partial", paused: true }, now)).toBe("Paused");
  expect(health({ ...task, ran_at: null, success_at: due }, now - 2000)).toBe("Awaiting receipt");
  expect(health({ ...task, ran_at: due, outcome: "in_progress" }, now)).toBe("Receipt overdue");
});
it("checks all three divisions, freshness, late sync and missing confirmation", () => {
  expect(monitorIssue(ready, now)).toMatch(/Stale/);
  expect(monitorIssue(ready, now - 1)).toBeNull();
  expect(
    monitorIssue({ ...ready, details: { ...ready.details, "Bright Digital": "Partial" } }, now - 1),
  ).toMatch(/Incomplete/);
  expect(monitorIssue({ ...ready, details: {} }, now - 1)).toMatch(/Incomplete/);
  const s = systemHealth(
    [
      task,
      { ...task, outcome: "failed" },
      { ...task, paused: true },
      { ...task, policy: "Provider only", ran_at: null },
    ],
    null,
    now,
  );
  expect(s).toMatchObject({ active: 3, alerts: 1, unverified: 1, inbox: "No inbox check" });
});
it("requires both outputs for combined research without counting paused providers", () => {
  const child = { ...task, slug: "discovery", paused: true };
  const run = (r: Job) => health(groupJobs([task, r])[0], now);
  expect(run(child)).toBe("Successful");
  expect(run({ ...child, outcome: "partial" })).toBe("Partial");
  expect(run({ ...child, ran_at: "2026-12-10T17:20:00Z" })).toBe("Receipt overdue");
  expect(
    health(
      groupJobs([
        { ...task, slug: "media-pitches", ran_at: null },
        { ...child, slug: "growth" },
      ])[0],
      now,
    ),
  ).toBe("Successful");
});
it("includes the monthly review only on first Friday", () => {
  for (const day of ["01", "08"]) {
    const friday = "2027-01-" + day + "T22:35:00Z";
    const job = groupJobs([
      { ...task, slug: "ops", due_at: friday, ran_at: friday, success_at: friday },
      { ...task, slug: "review", paused: true },
    ])[0];
    expect(health(job, Date.parse(friday) + 7200000)).toBe(day === "01" ? "Receipt overdue" : "Successful");
  }
});
it("indexes streams by path and excludes reports from work counts and vault board", () => {
  const report = {
    obsidian_path: "Tasks/Relay-report-automation-health-2026-12-11.md",
    title: "hidden",
    status: "backlog",
  } as TaskRow;
  expect(isReport(report)).toBe(true);
  expect(reportStream(report)).toBe("automation-health");
  expect(
    renderCommandBoard({
      tasks: [report, { ...report, title: "real", obsidian_path: null, status: "failed" }],
      agents: [],
      brands: [],
    }),
  ).toContain("BLOCKED (1)");
  expect(renderCommandBoard({ tasks: [report], agents: [], brands: [] })).not.toContain("hidden");
});
it("requires an explicit acknowledgment and normalizes both legacy aliases", () => {
  const t = {
    created_at: due,
    obsidian_path: "Tasks/Relay-a.md",
    frontmatter: { relay_to: "Claude", brightos_synced_at: due },
    status: "assigned",
  };
  expect(role("ALYSSA · VA")).toBe("Alyssa");
  expect(role("ChatGPT")).toBe("Codex");
  expect(staleRelay(t, now + 86400000)).toBe(true);
  expect(relayState(t)).toMatch(/awaiting acknowledgment/);
  expect(
    relayState({ ...t, frontmatter: { ...t.frontmatter, relay_ack_by: "Codex", relay_ack_at: due } }),
  ).toMatch(/awaiting/);
  expect(
    relayState({ ...t, frontmatter: { ...t.frontmatter, relay_ack_by: "Cowork", relay_ack_at: due } }),
  ).toBe("Acknowledged");
});
