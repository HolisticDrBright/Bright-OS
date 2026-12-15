import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { AGENT, HUMAN, authState, createMockDb, dbHolder, makeReq } from "../helpers/harness";
import { GET, POST } from "@/app/api/business/route";
import { emptyBook, fromCSV, toCSV } from "@/components/hud/business";
import { aggregateSchema, reconciliation, decodeMonth } from "@/lib/business-metrics";
import { readGoogle, reportingEnd } from "@/lib/business-google";
vi.mock("@/lib/supabase/admin", () => import("../helpers/admin-mock"));
vi.mock("@/lib/auth", () => import("../helpers/auth-mock"));
vi.mock("@/lib/gsc", () => ({ getAccessToken: vi.fn().mockResolvedValue("test") }));
const month = "2025-12";
const payload = {
  source: "jane" as const,
  through: "2025-12-31",
  metrics: { held: 3, no_shows: 0, refunds_usd: null },
};
const sample = {
  month,
  source: "jane",
  origin: "import",
  recorded_at: "2026-01-01T08:00:00+00:00",
  payload,
  revision: 1,
};
const body = { kind: "aggregate", month, revision: 0, payload };
const req = (b: unknown = body, origin = "same-origin") =>
  makeReq("http://local/api/business?month=" + month, {
    method: "POST",
    headers: { "sec-fetch-site": origin },
    body: b,
  });
beforeEach(() => {
  authState.actor = HUMAN;
  dbHolder.db = createMockDb();
});
afterEach(() => {
  vi.unstubAllEnvs();
});
it("blocks agents and cross-site writes", async () => {
  authState.actor = AGENT("codex");
  expect((await GET(req())).status).toBe(401);
  expect((await POST(req())).status).toBe(401);
  authState.actor = HUMAN;
  expect((await POST(req(body, "cross-site"))).status).toBe(403);
  expect(dbHolder.db!.__ops).toHaveLength(0);
});
it("refuses identifiers, unknown fields, fractional counts and wrong reporting periods", async () => {
  for (const extra of [
    { email: "redacted" },
    { metrics: { held: 1.5 } },
    { metrics: { name: 3 } },
    { metrics: { held: -1 } },
    { through: "2025-11-30" },
    { metrics: { held: null } },
    { through: "2025-02-30" },
  ])
    expect((await POST(req({ ...body, payload: { ...payload, ...extra } }))).status).toBe(400);
  expect(dbHolder.db!.__ops).toHaveLength(0);
  expect(
    aggregateSchema.safeParse({ ...payload, source: "affiliate", metrics: { paid_usd: 1.123 } }).success,
  ).toBe(false);
  expect(
    aggregateSchema.safeParse({ ...payload, source: "affiliate", metrics: { paid_usd: 0 } }).success,
  ).toBe(true);
});
it("reads back the committed month and rejects stale and racing writers", async () => {
  let saved = false;
  dbHolder.db = createMockDb((op) => {
    if (op.method === "insert") {
      saved = true;
      return { data: { revision: 1 } };
    }
    return { data: saved ? [sample] : [] };
  });
  const result = await POST(req());
  expect(result.status).toBe(200);
  expect((await result.json()).feeds[0].payload.metrics).toEqual(payload.metrics);
  expect((await POST(req())).status).toBe(409);
  expect(dbHolder.db.__ops.filter((o) => o.method === "insert")).toHaveLength(1);
  dbHolder.db = createMockDb((op) =>
    op.method === "insert" ? { error: { code: "23505", message: "race" } } : { data: [] },
  );
  expect((await POST(req())).status).toBe(409);
});
it("manual month snapshots keep zero and blank distinct and reject malformed imports", async () => {
  const rows = emptyBook().slice(0, 7);
  const send = () => POST(req({ month, kind: "manual", revision: 0, payload: { rows } }));
  expect((await send()).status).toBe(400);
  rows[0][6] = "0";
  rows[0][2] = "4";
  expect(reconciliation(payload, rows)).toEqual(["Held"]);
  expect(decodeMonth([{ ...sample, source: "manual", payload: { rows } }]).manual?.payload.rows[0][6]).toBe(
    "0",
  );
  rows[0][5] = "nonnumeric";
  expect((await send()).status).toBe(400);
  const book = emptyBook();
  expect(fromCSV(toCSV(book, 2026), 2026)).toEqual(book);
  expect(() => fromCSV(toCSV(book, 2026), 2027)).toThrow();
});
it("reads only aggregate Google results and keeps click and booking events separate", async () => {
  vi.stubEnv("GSC_CLIENT_EMAIL", "test");
  vi.stubEnv("GSC_PRIVATE_KEY", "test");
  vi.stubEnv("BRIGHT_GA4_PROPERTY", "123");
  vi.stubEnv("BRIGHT_GSC_SITE", "sc-domain:example.com");
  const f: typeof fetch = async (url, init) => {
    const args = JSON.parse(String(init?.body));
    if (String(url).includes("searchAnalytics")) {
      expect(args.dimensions).toBeUndefined();
      expect(args.dataState).toBe("final");
      return Response.json({ rows: [{ clicks: 0, impressions: 10 }] });
    }
    return Response.json({
      metadata: { timeZone: "America/Los_Angeles" },
      rows: args.dimensions
        ? [{ dimensionValues: [{ value: "booking_route_click" }], metricValues: [{ value: "2" }] }]
        : [{ metricValues: [{ value: "3" }, { value: "2" }, { value: "5" }] }],
    });
  };
  const m = (await readGoogle("ga4", month, f)).metrics;
  expect(m.booking_route_click).toBe(2);
  expect(m.booking_completed).toBeUndefined();
  expect(m.page_views).toBe(5);
  expect((await readGoogle("gsc", month, f)).metrics.clicks).toBe(0);
  await expect(
    readGoogle("ga4", month, async () => Response.json({ metadata: { subjectToThresholding: true } })),
  ).rejects.toThrow();
  expect(reportingEnd("2026-03", new Date("2026-03-09T07:30:00Z"), 1)).toBe("2026-03-08");
});
