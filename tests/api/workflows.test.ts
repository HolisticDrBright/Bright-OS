import { beforeEach, it, expect, vi } from "vitest";
import { PATCH as patchTask } from "@/app/api/tasks/[id]/route";
import { GET, POST } from "@/app/api/planning/route";
import { GET as index } from "@/app/api/knowledge/route";
import { POST as thread } from "@/app/api/outreach/route";
import { POST as decide } from "@/app/api/decisions/[id]/decide/route";
import { HUMAN, AGENT, authState, dbHolder, makeReq, createMockDb, uuid } from "../helpers/harness";
vi.mock("@/lib/supabase/admin", () => import("../helpers/admin-mock"));
vi.mock("@/lib/auth", () => import("../helpers/auth-mock"));
const url = "http://local/api/planning";
const at = "2026-12-15T12:01:00+00:00";
const req = (body: unknown, site = "same-origin") =>
  makeReq(url, { method: "POST", headers: { "sec-fetch-site": site }, body });
const opportunity = {
  title: "Trial workshop",
  business: "Corporate Wellness",
  owner: "Alyssa",
  stage: "Discovery",
  kind: "opportunity",
  sourceId: null,
  due: "2027-01-01",
  channel: "Referral",
  next: "Confirm attendance",
  cents: 15000,
  chance: 75,
  expected: "2027-01-01",
};
const first = { id: uuid(32), revision: 0, payload: opportunity };
const current = { ...first, recorded_at: at, revision: 1 };
const inbound = {
  key: "a".repeat(64),
  at,
  category: "Possible interest",
  previous: "review",
  reviewed: null,
  stage: "won",
  amount: 400.25,
};
beforeEach(() => {
  authState.actor = HUMAN;
  dbHolder.db = createMockDb((op) => {
    if (op.table === "outreach_review") return { data: { stage: "won" } };
    if (op.method === "insert") return { data: { ...(op.payload as object), recorded_at: at } };
    if (op.table === "bright_plans_latest") return { data: op.modifiers.maybeSingle ? current : [current] };
  });
});
it("keeps knowledge, plans, revisions and attribution operator only", async () => {
  authState.actor = AGENT("codex");
  expect((await GET(makeReq(url))).status).toBe(401);
  expect((await index()).status).toBe(401);
  expect((await POST(req(first))).status).toBe(401);
  expect((await thread(req(inbound))).status).toBe(401);
  expect(dbHolder.db!.__ops).toHaveLength(0);
});
it("blocks cross-site writes and rejects unlisted fields and contact data", async () => {
  expect((await POST(req(first, "cross-site"))).status).toBe(403);
  expect((await thread(req(inbound, "cross-site"))).status).toBe(403);
  for (const p of [
    { phone: "test" },
    { owner: "Unknown" },
    { due: "2026-02-30" },
    { title: "test@example.invalid" },
    { chance: 101 },
    { cents: 0.5 },
    { stage: "Won", cents: null },
  ]) {
    expect((await POST(req({ ...first, payload: { ...opportunity, ...p } }))).status).toBe(400);
  }
  expect(dbHolder.db!.__ops).toHaveLength(0);
});
it("reads back the appended revision, limits meetings and disables caching", async () => {
  const saved = await POST(req(first));
  expect((await saved.json()).entry).toMatchObject(current);
  const r = await GET(makeReq(url));
  expect(r.headers.get("cache-control")).toContain("no-store");
  expect((await r.json()).plans).toHaveLength(1);
  expect(dbHolder.db!.__ops.at(-1)?.filters[0].column).toContain("advisory-board");
  const update = await POST(req({ ...first, revision: 1 }));
  expect((await update.json()).entry.revision).toBe(2);
});
it("rejects stale revisions, changes of identity and missing links", async () => {
  expect((await POST(req({ ...first, revision: 2 }))).status).toBe(409);
  expect(
    (await POST(req({ ...first, revision: 1, payload: { ...opportunity, title: "Something else" } }))).status,
  ).toBe(409);
  expect((await POST(req({ ...first, payload: { ...opportunity, sourceId: uuid(23) } }))).status).toBe(409);
  expect(dbHolder.db!.__ops.every((o) => o.method === "select")).toBe(true);
});
it("identifies duplicate titles, incomplete readback and missing migrations", async () => {
  dbHolder.db = createMockDb(() => ({ error: { message: "duplicate", code: "23505" } }));
  expect((await POST(req(first))).status).toBe(409);
  dbHolder.db = createMockDb(() => ({ data: {} }));
  expect((await POST(req(first))).status).toBe(503);
  const r = await GET(makeReq(url));
  expect((await r.json()).plans).toBeNull();
  expect((await GET(makeReq(url + "?history=x"))).status).toBe(400);
});
it("never treats suppression, declines, unclear or automated replies as wins or bookings", async () => {
  for (const category of ["Declined", "Opt-out · check suppression", "Automated / bounce", "Needs review"]) {
    for (const stage of ["booked", "won"])
      expect(
        (await thread(req({ ...inbound, category, stage, amount: stage === "won" ? 10 : null }))).status,
      ).toBe(400);
  }
  expect(dbHolder.db!.__ops).toHaveLength(0);
});
it("compares campaign category, review timestamp and stage on write", async () => {
  expect((await thread(req(inbound))).status).toBe(200);
  const filters = dbHolder.db!.__ops[0].filters;
  expect(filters.map((x) => x.column)).toEqual([
    "thread_key",
    "received_at",
    "category",
    "stage",
    "reviewed_at",
  ]);
  expect(filters.at(-1)?.op).toBe("is");
  dbHolder.db = createMockDb();
  expect((await thread(req({ ...inbound, reviewed: at }))).status).toBe(409);
});
it("blocks fabricated relay evidence on ordinary tasks", async () => {
  dbHolder.db = createMockDb(() => ({ data: { status: "in_progress", frontmatter: {} } }));
  const ctx = { params: Promise.resolve({ id: first.id }) };
  expect(
    (await patchTask(req({ frontmatter: { relay_reviewed_at: at, relay_verification: "verified" } }), ctx))
      .status,
  ).toBe(422);
  expect(dbHolder.db!.__ops).toHaveLength(1);
});
it("keeps two simultaneous human reviews from overwriting one another", async () => {
  dbHolder.db = createMockDb((op) =>
    op.method === "select" ? { data: { id: first.id, status: "pending" } } : { data: null },
  );
  const ctx = { params: Promise.resolve({ id: first.id }) };
  expect((await decide(req({ action: "approve" }, "cross-site"), ctx)).status).toBe(403);
  expect((await decide(req({ action: "approve" }), ctx)).status).toBe(409);
  expect(dbHolder.db!.__ops).toHaveLength(2);
  expect(dbHolder.db!.__ops[1].filters.at(-1)).toMatchObject({ column: "status", value: "pending" });
});
