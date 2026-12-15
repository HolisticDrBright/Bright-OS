import { expect, it, vi, beforeEach } from "vitest";
import { mkdtemp, writeFile, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { POST, PATCH } from "@/app/api/handoffs/route";
import { PATCH as edit } from "@/app/api/tasks/[id]/route";
import { HUMAN, AGENT, authState, createMockDb, dbHolder, makeReq, uuid } from "../helpers/harness";
import { renderNoteWriteback, syncNoteToDb, parseTaskNote } from "@/watcher/sync";
import { ingest, checkBrief, scheduleName } from "@/watcher/cowork";
import { importAggregate } from "@/watcher/aggregates";
import type { TaskRow } from "@/types/db";
vi.mock("@/lib/supabase/admin", () => import("../helpers/admin-mock"));
vi.mock("@/lib/auth", () => import("../helpers/auth-mock"));

const version = "2025-12-10T09:00:00.000Z";
const id = uuid(42);
const input = {
  requestId: uuid(3),
  title: "Check workflow",
  to: "Cowork",
  body: "Review the report",
  criteria: "Return a dated artifact",
  due: "2025-12-11T16:45:00.000Z",
  parent: null,
  brand: uuid(7),
};
let task: TaskRow;
const req = (body: unknown, method = "PATCH") =>
  makeReq("http://local/api/handoffs", { method, headers: { "sec-fetch-site": "same-origin" }, body });
const act = (action: string, note?: string) => PATCH(req({ id, action, version, note }));
beforeEach(() => {
  authState.actor = HUMAN;
  task = {
    id,
    created_at: version,
    updated_at: version,
    title: input.title,
    frontmatter: {
      relay_to: input.to,
      relay_criteria: input.criteria,
      relay_from: "Dr. Bright",
      relay_text: input.body,
      brightos_synced_at: version,
    },
    due_at: input.due,
    status: "assigned",
    obsidian_path: "Tasks/Relay-a.md",
    source: "chat",
    brand_id: input.brand,
    agent_id: uuid(1),
  };
  dbHolder.db = createMockDb((op) => {
    if (op.table === "agents") return { data: [{ name: "COWORK", id: uuid(1) }] };
    if (op.table === "tasks") {
      if (op.method === "update") Object.assign(task, op.payload);
      return { data: task };
    }
    if (op.table === "claims") return { count: 0 };
  });
});
it("links follow-ups with an exact recipient, business, deadline and acceptance criteria", async () => {
  const r = await POST(req({ ...input, parent: uuid(5) }, "POST"));
  expect(r.status).toBe(201);
  expect(dbHolder.db!.__ops.at(-1)?.payload).toMatchObject({
    agent_id: uuid(1),
    brand_id: uuid(7),
    due_at: input.due,
    frontmatter: { relay_from: "Dr. Bright", relay_parent: uuid(5), relay_criteria: input.criteria },
  });
  expect((await POST(req({ ...input, from: "Codex" }, "POST"))).status).toBe(400);
});
it("rejects cross-business follow-ups and duplicate retries", async () => {
  expect((await POST(req({ ...input, parent: id, brand: uuid(8) }, "POST"))).status).toBe(409);
  dbHolder.db = createMockDb((op) =>
    op.table === "agents"
      ? { data: [{ name: "COWORK", id: uuid(1) }] }
      : { error: { code: "23505", message: "duplicate" } },
  );
  expect((await POST(req(input, "POST"))).status).toBe(409);
});
it("requires recipient acknowledgment, evidence, human verification and version checks", async () => {
  expect((await act("acknowledge")).status).toBe(403);
  authState.actor = AGENT("codex");
  expect((await act("acknowledge")).status).toBe(403);
  authState.actor = AGENT("cowork");
  expect((await act("result", "A")).status).toBe(409);
  expect((await act("acknowledge")).status).toBe(200);
  expect(task.status).toBe("in_progress");
  expect(task.frontmatter.brightos_synced_at).toBeUndefined();
  expect((await act("result", "A")).status).toBe(200);
  expect(task.status).toBe("awaiting_approval");
  expect((await act("verify", "Good")).status).toBe(403);
  authState.actor = HUMAN;
  expect((await edit(req({ status: "verified" }), { params: Promise.resolve({ id }) })).status).toBe(422);
  expect((await act("return", "Missing date")).status).toBe(200);
  expect(task.frontmatter.relay_result).toBeUndefined();
  authState.actor = AGENT("cowork");
  expect((await act("result", "A dated report")).status).toBe(200);
  authState.actor = HUMAN;
  expect(
    (await PATCH(req({ id, action: "verify", version: "2025-12-01T10:00:00Z", note: "checked" }))).status,
  ).toBe(409);
  expect((await act("verify", "Checked report date")).status).toBe(200);
  expect(task.status).toBe("verified");
  expect(task.frontmatter.relay_verification).toBe("Checked report date");
});
it("does not accept unverified claims or report acknowledgments", async () => {
  task.status = "in_progress";
  Object.assign(task.frontmatter, { relay_ack_by: "Cowork", relay_ack_at: version, relay_result: "Test" });
  dbHolder.db = createMockDb((op) => (op.table === "tasks" ? { data: task } : { count: 1 }));
  expect((await act("verify", "Checked")).status).toBe(422);
  task.obsidian_path = "Tasks/Relay-report-ops-2025-12-10.md";
  expect((await act("verify", "Checked")).status).toBe(404);
});
it("round trips a vault acknowledgment and preserves the precise deadline without accepting review metadata", async () => {
  const note = renderNoteWriteback(null, task, { agentName: "COWORK" });
  const parsed = parseTaskNote(note, "Tasks/Relay-a.md");
  expect(parsed.due).toBe(input.due);
  expect(parsed.frontmatter.relay_criteria).toBe(input.criteria);
  const now = new Date("2025-12-10T10:00:00Z");
  const content = note.replace(
    "status: assigned",
    "status: assigned\nrelay_ack_at: 2025-12-10T09:10:00Z\nrelay_ack_by: Claude\nrelay_result: checked\nrelay_reviewed_at: forged",
  );
  const sync = await syncNoteToDb(dbHolder.db as never, {
    relPath: task.obsidian_path!,
    content,
    mtime: now,
    now,
  });
  expect(sync.kind).toBe("db_updated");
  expect(task.frontmatter).toMatchObject({
    relay_ack_source: "vault",
    relay_ack_by: "Cowork",
    relay_result: "checked",
  });
  expect(task.frontmatter.relay_reviewed_at).toBeUndefined();
  expect(task.status).toBe("in_progress");
  expect(() => parseTaskNote("---js\nanything\n---", "a.md")).toThrow();
});
it("only records a successful renamed briefing with a nonempty dated file", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "bright-test-"));
  const file = "BrightOS/Executive Briefings/2025-12-10 Morning Brief.md";
  const sample = [
    "---",
    "type: completion-report",
    "agent: Cowork",
    "automation: KEEP - Morning brief v2",
    "executed_at: 2025-12-10T07:45:00-08:00",
    "status: completed",
    "owner: Codex",
    "approval_required: no",
    "report_file: " + file,
    "---",
    "## Summary of findings",
    "Checked",
    "## Blockers",
    "None",
    "## Next recommended action",
    "Review",
  ].join("\n");
  const db = createMockDb((op) =>
    op.table === "bright_schedules"
      ? { data: [{ title: "Bright OS executive morning briefing", slug: "briefing" }] }
      : undefined,
  );
  try {
    expect(scheduleName("KEEP - Morning brief v2")).toBe("executive morning briefing");
    await expect(ingest(db as never, sample, dir)).rejects.toThrow();
    await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await writeFile(path.join(dir, file), "Today");
    await expect(checkBrief(dir, file, "2025-12-11")).rejects.toThrow();
    await ingest(db as never, sample, dir);
    expect(db.__ops.at(-1)?.payload).toMatchObject({ slug: "briefing", outcome: "completed" });
    await expect(importAggregate(db as never, dir, "../other.json")).rejects.toThrow();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it("only imports a source-matched aggregate file once and preserves its cutoff", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "bright-metrics-"));
  const folder = path.join(dir, "BrightOS", "Aggregates");
  const file = "jane-2025-12.json";
  const payload = { source: "jane", through: "2025-12-31", metrics: { held: 4, no_shows: 0 } };
  const incoming = { revision: 0, payload };
  const rows: unknown[] = [];
  const db = createMockDb((op) => {
    if (op.method === "insert") {
      rows.push({ ...(op.payload as object), recorded_at: version });
      return { data: { revision: 1 } };
    }
    return { data: rows };
  });
  try {
    await mkdir(folder, { recursive: true });
    await writeFile(path.join(folder, file), JSON.stringify(incoming));
    const saved = await importAggregate(db as never, dir, file);
    expect(saved.feeds[0]).toMatchObject({ origin: "vault", revision: 1, payload });
    await expect(importAggregate(db as never, dir, file)).rejects.toThrow();
    await writeFile(
      path.join(folder, file),
      JSON.stringify({ ...incoming, revision: 1, payload: { ...payload, source: "practice_better" } }),
    );
    await expect(importAggregate(db as never, dir, file)).rejects.toThrow();
    expect(rows).toHaveLength(1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
