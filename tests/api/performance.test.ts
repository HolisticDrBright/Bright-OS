import { afterEach, it, expect, vi } from "vitest";
import { mkdtemp, writeFile, mkdir, symlink, link, unlink, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authState, dbHolder, createMockDb, makeReq, HUMAN, AGENT, type Responder } from "../helpers/harness";
import { GET, POST } from "@/app/api/performance/route";
import { batch, sampler, pipelineCounts } from "@/lib/performance/collector";
import { runStatus, inspectRelay } from "@/lib/performance/watchdog";
import { saveSlice, save, Stale } from "@/lib/performance/store";
import { snapshot, unitKeys, type Row, type Slice, type Touch } from "@/lib/performance/model";
import {
  score,
  current,
  collectNet,
  linked,
  attribution,
  trends,
  efficiency,
  heartbeat,
  reconcile,
} from "@/lib/performance/insights";
import type { Entry } from "@/lib/planning";
import type { Job } from "@/components/hud/health";
vi.mock("@/lib/supabase/admin", () => import("../helpers/admin-mock"));
vi.mock("@/lib/auth", () => import("../helpers/auth-mock"));
const day = "2025-01-01",
  at = day + "T18:00:00Z",
  now = Date.parse(at);
const first: Slice = {
  business: "clinic",
  feed: "ga4",
  period: "day",
  day,
  through: day,
  metrics: { sessions: 4 },
  revision: 0,
};
const row: Row = { ...first, recorded_at: at, origin: "vault", revision: 1 };
const dates = (n: number) => "2025-01-" + String(n).padStart(2, "0");
const days = Array.from({ length: 31 }, (_, i) => ({ ...row, day: dates(i + 1), through: dates(i + 1) }));
const db = (respond: Responder) => {
  dbHolder.db = createMockDb(respond);
  return dbHolder.db as unknown as SupabaseClient;
};
const submit = (body: unknown, site = "same-origin") =>
  POST(
    makeReq("http://localhost/api/performance", {
      method: "POST",
      body,
      headers: { "sec-fetch-site": site },
    }),
  );
let root = "";
afterEach(async () => {
  authState.actor = null;
  dbHolder.db = null;
  vi.unstubAllEnvs();
  if (root) await rm(root, { recursive: true, force: true });
  root = "";
});
it("protects reads, writes and cross-site requests", async () => {
  db(() => ({ count: 0 }));
  for (const actor of [null, AGENT("Codex")]) {
    authState.actor = actor;
    expect((await GET()).status).toBe(401);
    expect((await submit({})).status).toBe(401);
  }
  authState.actor = HUMAN;
  expect((await submit({}, "cross-site")).status).toBe(403);
  expect((await submit({ kind: "measure", value: { ...first, details: "hidden" } })).status).toBe(400);
  expect(dbHolder.db?.__ops).toEqual([]);
});
it("paginates history, hides relay bodies and surfaces truncated feeds", async () => {
  authState.actor = HUMAN;
  db((o) => {
    if (o.table === "bright_indicator_latest")
      return {
        count: 501,
        data: o.filters.some((x) => x.op === "range" && (x.value as number[])[0] === 0)
          ? Array(500).fill(row)
          : [row],
      };
    if (o.table === "tasks")
      return {
        data: [
          { obsidian_path: "Tasks/Relay-check.md", frontmatter: { relay_to: "Codex", relay_text: "hidden" } },
        ],
        count: 1,
      };
    if (o.table === "outreach_review") return { count: 501 };
    return { count: 0 };
  });
  const r = await GET();
  expect(r.status).toBe(200);
  const data = await r.json();
  expect(data.rows.length).toBe(501);
  expect(JSON.stringify(data)).not.toContain("hidden");
  expect(data.gaps).toContain("Interest queue incomplete");
  expect(data.usage.usd).toBeNull();
  expect(r.headers.get("cache-control")).toContain("no-store");
});
it("rejects unexpected fields, mixed businesses, impossible dates and invalid totals", () => {
  for (const delta of [
    { metrics: { free_text: 0 } },
    { metrics: { sessions: 1.5 } },
    { metrics: { sessions: -1 } },
    { metrics: { sessions: 1, engaged: 2 } },
    { period: "month", day: dates(2) },
    { feed: "jane", business: "digital", metrics: { due: 2 } },
    { business: "digital", feed: "sellbird", metrics: { placement_tests: 2, inbox: 3 } },
    { feed: "sales", metrics: { gross_usd: 3.123 } },
  ])
    expect(snapshot.safeParse({ ...first, ...delta }).success).toBe(false);
  expect(snapshot.safeParse({ ...first, metrics: { booking_completed: 0 } }).success).toBe(true);
});
it("replays identical files without appending, rejects stale edits and reads saves back", async () => {
  let state: unknown = null;
  const client = db((o) =>
    o.method === "insert"
      ? { data: (state = { ...(o.payload as object), recorded_at: at }) }
      : { data: state },
  );
  expect(await saveSlice(client, first, "vault")).toBe(true);
  expect(await saveSlice(client, first, "vault")).toBe(false);
  await expect(saveSlice(client, { ...first, metrics: { sessions: 8 } }, "vault")).rejects.toBeInstanceOf(
    Stale,
  );
  await expect(
    saveSlice(client, { ...first, revision: 1, metrics: { sessions: 8 } }, "google"),
  ).rejects.toBeInstanceOf(Stale);
  expect(dbHolder.db?.__ops.filter((x) => x.method === "insert")).toHaveLength(1);
});
it("treats unconfirmed saves as failures", async () => {
  authState.actor = HUMAN;
  db((o) => (o.method === "insert" ? { data: { revision: 1 } } : { data: null }));
  expect((await submit({ kind: "measure", value: first })).status).toBe(503);
});
it("keeps days, weeks, months and quarters complete without counting overlapping totals", () => {
  const monthly: Row = { ...row, period: "month", through: dates(31), metrics: { sessions: 130 } };
  expect(trends(days, "sessions", "Week", dates(12), 1)[0].value).toBe(28);
  expect(trends(days.slice(8), "sessions", "Week", dates(12), 1)[0].value).toBeNull();
  expect(trends([...days, monthly], "sessions", "Month", dates(31), 1)[0].value).toBe(130);
  expect(trends(days, "sessions", "Day", dates(31), 1)[0].value).toBe(4);
  expect(trends([monthly], "sessions", "Quarter", "2025-03-31", 1)[0].value).toBeNull();
  expect(reconcile([monthly, ...days], [])).toHaveLength(1);
});
it("preserves zero, unknown and nonadditive audiences", () => {
  expect(current(days, "booking_completed", "2025-01")).toBeNull();
  expect(
    current([{ ...row, metrics: { booking_completed: 0 } }], "booking_completed", "2025-01")?.value,
  ).toBe(0);
  expect(current(days.slice(1), "sessions", "2025-01")).toBeNull();
  expect(
    current(
      days.map((r) => ({ ...r, metrics: { reach: 20 } })),
      "reach",
      "2025-01",
    ),
  ).toBeNull();
  expect(
    current([{ ...row, period: "month", through: dates(30) }, days[30]], "sessions", "2025-01")?.value,
  ).toBe(8);
});
it("uses confirmed targets for all nine businesses", () => {
  expect(unitKeys).toHaveLength(9);
  for (const key of unitKeys) expect(score([], key, "2025-01").observed).toBe(0);
  expect(score([row, { ...row, period: "goal", through: dates(31) }], "clinic", "2025-01").met).toBe(1);
});
it("withholds net collections for missing or mismatched data", () => {
  const jane: Row = { ...row, feed: "jane", metrics: { gross_usd: 12.32, refunds_usd: 1 } };
  const pb: Row = { ...jane, feed: "practice_better" };
  expect(collectNet([jane], "clinic", "2025-01")).toBeNull();
  expect(collectNet([jane, { ...pb, period: "month", through: dates(3) }], "clinic", "2025-01")).toBeNull();
  expect(collectNet([jane, pb], "clinic", "2025-01")?.value).toBe(22.64);
});
it("requires ordered recipient evidence and a subsequent review", () => {
  const f = {
    relay_ack_at: at,
    relay_ack_by: "Cowork",
    relay_to: "Cowork",
    relay_result_at: at,
    relay_result: "Checked",
    relay_reviewed_at: at,
    relay_verification: "Passed",
  };
  const t = {
    status: "verified",
    created_at: at,
    due_at: null,
    obsidian_path: "Tasks/Relay-test.md",
    frontmatter: f,
  };
  expect(inspectRelay(t, now)).toBe("verified");
  expect(inspectRelay({ ...t, frontmatter: { ...f, relay_ack_by: "Codex" } }, now)).toBe("unverified");
  expect(inspectRelay({ ...t, frontmatter: { ...f, relay_result_at: "2025-01-01T16:00:00Z" } }, now)).toBe(
    "unverified",
  );
  expect(inspectRelay({ ...t, status: "assigned", frontmatter: { relay_to: "Codex" } }, now + 700000)).toBe(
    "late",
  );
  expect(inspectRelay({ ...t, obsidian_path: "Tasks/Relay-report-test.md" }, now)).toBe("skip");
});
it("separates provider gaps, stale success, clock errors and quiet checks", () => {
  const job = { slug: "briefing", due_at: at, ran_at: at, success_at: at, outcome: "no_update" } as Job;
  expect(runStatus(job, now)).toBe("Successful");
  expect(runStatus({ ...job, success_at: "2025-01-01T15:00:00Z" }, now)).toContain("unverified");
  expect(runStatus({ ...job, slug: "inbox-am", outcome: null, ran_at: null }, now + 3600100)).toContain(
    "Provider",
  );
  expect(heartbeat(at, now + 720001)).toBe("Check overdue");
  expect(heartbeat(at, now - 80000)).toBe("Check clock");
});
it("confines vault inputs and blocks symlinks, hardlinks, duplicate keys and malformed files", async () => {
  root = await mkdtemp(join(tmpdir(), "pulse-"));
  const folder = join(root, "Work", "BrightOS", "Aggregates");
  await mkdir(folder, { recursive: true });
  const name = "Aggregates/Performance.json";
  const file = join(folder, "Performance.json"),
    other = join(root, "other");
  await writeFile(other, JSON.stringify({ version: 1, rows: [first] }));
  await symlink(other, file);
  await expect(batch(root, name)).rejects.toThrow();
  await unlink(file);
  await link(other, file);
  await expect(batch(root, name)).rejects.toThrow();
  await unlink(other);
  expect(await batch(root, name)).toEqual([first]);
  await writeFile(file, JSON.stringify({ version: 1, rows: [first, first] }));
  await expect(batch(root, name)).rejects.toThrow();
  await writeFile(file, "{");
  await expect(batch(root, name)).rejects.toThrow();
});
it("limits GHL queries to scoped GETs and drops all row detail", async () => {
  const data = await pipelineCounts("location1", "pipeline1", "token", async (u, init) => {
    const url = new URL(String(u));
    expect(url.searchParams.get("pipelineId")).toBe("pipeline1");
    expect(url.searchParams.get("limit")).toBe("1");
    expect(init?.method).toBe("GET");
    expect(init?.redirect).toBe("error");
    return Response.json({
      meta: { total: 10 },
      opportunities: [
        { pipelineId: "pipeline1", status: url.searchParams.get("status"), contact: "private" },
      ],
    });
  });
  expect(data).toEqual({ open: 10, won: 10, lost: 10 });
  await expect(
    pipelineCounts("location1", "pipeline1", "token", async () =>
      Response.json({ meta: { total: 1 }, opportunities: [{ pipelineId: "other", status: "won" }] }),
    ),
  ).rejects.toThrow();
});
it("reports an independent aggregate pulse without a fake successful run", async () => {
  for (const k of [
    "GSC_CLIENT_EMAIL",
    "BRIGHT_GHL_DIGITAL_PIPELINE",
    "BRIGHT_GHL_EXECUTIVE_PIPELINE",
    "BRIGHT_GHL_CORPORATE_PIPELINE",
  ])
    vi.stubEnv(k, "");
  const client = db((o) => (o.table === "bright_pulses" ? { data: { checked_at: at } } : { count: 0 }));
  const result = await sampler(client, "")(new Date(at));
  expect(result).toMatchObject({ google: "off", ghl: "off", brief_ok: null, schedule_issues: null });
  expect(dbHolder.db?.__ops.filter((x) => x.method !== "select").map((x) => x.table)).toEqual([
    "bright_pulses",
  ]);
});
const id = "eada8d1a-5186-4000-8310-0e56328fb27f";
const touch: Touch = {
  plan_id: id,
  plan_revision: 1,
  revision: 0,
  origin: "Apollo",
  via: ["Instantly"],
  thread_key: "a".repeat(64),
};
const entry = {
  id,
  revision: 1,
  recorded_at: at,
  payload: { business: "Bright Digital Solutions", kind: "opportunity", stage: "Won", cents: 23456 },
} as Entry;
it("counts assisted opportunities once and removes attribution for reclassified threads", () => {
  const t = {
    thread_key: touch.thread_key!,
    stage: "won",
    division: "Bright Digital",
    category: "Possible interest",
    received_at: at,
  };
  const report = attribution(linked([entry], [touch], [t]));
  expect(report).toHaveLength(1);
  expect(report[0]).toMatchObject({ name: "Apollo", value: 23456 });
  for (const bad of [{ stage: "closed" }, { category: "Opt-out" }, { division: "Corporate Wellness" }]) {
    const result = attribution(linked([entry], [touch], [{ ...t, ...bad }]));
    expect(result[0].value).toBe(0);
    expect(result[0].name).toBe("Review required");
  }
});
it("blocks cross-business assignment and duplicate thread links", async () => {
  for (const division of ["Corporate Wellness", "Bright Digital"]) {
    const client = db((o) =>
      o.table === "bright_plans_latest"
        ? { data: entry }
        : o.table === "outreach_review"
          ? { data: { division, category: "Possible interest", stage: "won" } }
          : o.method === "insert"
            ? { error: { code: "23505", message: "conflict" } }
            : { data: null },
    );
    await expect(save(client, { kind: "touch", value: touch })).rejects.toBeInstanceOf(Stale);
    expect(dbHolder.db?.__ops.filter((x) => x.method === "insert").length).toBe(
      division === "Bright Digital" ? 1 : 0,
    );
  }
});
it("rates observed receipts only and keeps negative savings", async () => {
  const run = { slug: "review", ran_at: at, outcome: "completed" };
  const feedback = {
    ...run,
    minutes_before: 1,
    minutes_after: 3,
    opportunities: 0,
    revision: 1,
    useful: true,
  };
  const result = efficiency([run], [feedback, { ...feedback, ran_at: "2025-01-02T12:00:00Z" }]);
  expect(result[0]).toMatchObject({ saved: -2, reviewed: 1, recommendation: "Review more runs" });
  await expect(
    save(
      db(() => ({ data: null })),
      {
        kind: "review",
        value: {
          slug: "review",
          ran_at: at,
          minutes_before: 1,
          minutes_after: 3,
          opportunities: 0,
          revision: 0,
          useful: true,
        },
      },
    ),
  ).rejects.toBeInstanceOf(Stale);
});
