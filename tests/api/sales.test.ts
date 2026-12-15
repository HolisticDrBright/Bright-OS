import { it, expect, vi, afterEach } from "vitest";
import { mkdtemp, writeFile, mkdir, rm, symlink, link } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AGENT, HUMAN, authState, createMockDb, dbHolder } from "../helpers/harness";
import { GET } from "@/app/api/sales/route";
import { capture, collect, readers, unpack } from "@/lib/sales/store";
import { deals, results, rank, research, localSales } from "@/lib/sales/local";
import { campaigns, rate, relayState, state, total, type Campaign } from "@/lib/sales/model";
import { readCampaigns, readHold, readMail, fingerprint, instantly, type Read } from "@/lib/sales/instantly";
vi.mock("@/lib/supabase/admin", () => import("../helpers/admin-mock"));
vi.mock("@/lib/auth", () => import("../helpers/auth-mock"));
const now = new Date().toISOString();
const base = {
  emails_sent_count: 5,
  contacted_count: 4,
  reply_count: 1,
  reply_count_automatic: 2,
  bounced_count: 1,
  unsubscribed_count: 0,
  total_interested: 0,
  total_meeting_booked: 0,
  total_closed: 0,
};
const names = Object.fromEntries(campaigns.map((k) => [k, fingerprint(k)])) as Record<Campaign, string>;
const items = campaigns.map((id) => ({ id, status: 0 }));
const mock: Read = async (endpoint, p) =>
  endpoint === "campaigns"
    ? p.starting_after
      ? { items: items.slice(4) }
      : { items: items.slice(0, 4), next_starting_after: "cursor" }
    : { ...base, campaign_id: p.id };
let root = "",
  dir = "";
async function vault() {
  root = await mkdtemp(join(tmpdir(), "test-sales-"));
  dir = join(root, "Work", "BrightOS", "Outreach");
  await mkdir(join(dir, "Private", "Research"), { recursive: true });
  await mkdir(join(dir, "Data"));
  return localSales(root);
}
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  if (root) await rm(root, { recursive: true, force: true });
  root = "";
});
it("requires the operator and rejects agents", async () => {
  expect((await GET()).status).toBe(401);
  authState.actor = AGENT("Codex");
  expect((await GET()).status).toBe(401);
});
it("returns no-store summaries and rejects untrusted payload fields", async () => {
  authState.actor = HUMAN;
  dbHolder.db = createMockDb((op) =>
    op.table === "bright_sales_latest"
      ? {
          data: [
            {
              source: "hold",
              issue: null,
              attempted: now,
              success: now,
              as_of: now,
              metrics: { waiting: 8, content: "do not return" },
            },
          ],
        }
      : undefined,
  );
  const res = await GET();
  expect(res.headers.get("cache-control")).toContain("no-store");
  const data = await res.json();
  expect(data.feeds.hold.issue).toBe("format");
  expect(JSON.stringify(data)).not.toContain("do not return");
  expect(dbHolder.db.__ops.every((x) => x.method === "select")).toBe(true);
});
it("paginates inventory and queries all nine pinned campaigns individually", async () => {
  const read = vi.fn(mock);
  const result = await readCampaigns(read, names);
  expect(read).toHaveBeenCalledTimes(11);
  expect(
    total(
      result.rows.filter((x) => x.key !== "hold"),
      "sent",
    ),
  ).toBe(40);
  expect(result.rows[0]).toMatchObject({ automatic: 2, replies: 1, bounces: 1 });
  expect(JSON.stringify(result)).not.toContain("campaign_id");
});
it("does not accept partial, duplicate or cross-campaign statistics", async () => {
  for (const inv of [items.slice(1), [...items, items[0]]])
    await expect(readCampaigns(async () => ({ items: inv }), names)).rejects.toThrow("partial");
  await expect(
    readCampaigns(
      async (u, p) => (u === "campaigns" ? mock(u, p) : { ...base, campaign_id: "other" }),
      names,
    ),
  ).rejects.toThrow("partial");
  const value = await readCampaigns(
    async (u, p) => (u === "campaigns" ? { items: [...items, { id: "new" }] } : mock(u, p)),
    names,
  );
  expect(value.extra).toBe(1);
});
it("reports a failed HOLD scan independently of other sources", async () => {
  await expect(
    readHold(async () => ({ items: [{ id: "a", list_id: "other" }] }), "hold", fingerprint("hold")),
  ).rejects.toThrow("partial");
  expect(
    await readHold(
      async (_, p) =>
        p.starting_after
          ? { items: [] }
          : { items: [{ id: "x", list_id: "hold" }], next_starting_after: "end" },
      "hold",
      fingerprint("hold"),
    ),
  ).toEqual({ waiting: 1 });
  await expect(
    readHold(async () => ({ items: [], next_starting_after: "again" }), "hold", fingerprint("hold")),
  ).rejects.toThrow("partial");
});
it("confines the only provider POST to the list search body", async () => {
  vi.stubEnv("INSTANTLYAI_API", "fake");
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ items: [] }));
  vi.stubGlobal("fetch", fetch);
  await instantly("leads/list", { list_id: "test" });
  await instantly("campaigns/analytics/overview", { id: "campaign" });
  expect(fetch.mock.calls[0][0]).toBe("https://api.instantly.ai/api/v2/leads/list");
  expect(fetch.mock.calls[0][1].method).toBe("POST");
  expect(JSON.parse(String(fetch.mock.calls[0][1].body))).toEqual({ limit: 100, list_id: "test" });
  expect(fetch.mock.calls[1][1]).toMatchObject({ method: "GET", redirect: "error" });
});
it("keeps domain counts and the lowest known score, dropping addresses", async () => {
  const domains = ["first.invalid", "second.invalid", "third.invalid", "fourth.invalid"];
  vi.stubEnv("BRIGHT_SALES_DOMAINS", domains.join(","));
  const values = domains.map((x) => ({
    email: "nobody@" + x,
    warmup_status: 1,
    status: 1,
    stat_warmup_score: 98,
  }));
  await expect(readMail(async () => ({ items: values.slice(0, 3) }))).rejects.toThrow("partial");
  const result = await readMail(async () => ({
    items: [...values, { ...values[0], email: "other@" + domains[0], stat_warmup_score: 72, status: 0 }],
  }));
  expect(result[0]).toMatchObject({ total: 2, active: 1, score: 72 });
  expect(JSON.stringify(result)).not.toContain("@");
});
it("handles quoted CSV locally, never returns free text or assumes qualification", () => {
  const r = rank(
    'score,division,company,website_issue\r\n80,HR,"not, public",1\r\n60,BDS,"line\nbreak",no\r\n30,Executive,private,0',
  );
  expect(r).toEqual({
    total: 3,
    high: 1,
    mid: 1,
    low: 1,
    qualified: null,
    issues: 1,
    digital: 1,
    corporate: 1,
    executive: 1,
  });
  for (const input of [
    "score\n101",
    "score\n-1",
    'score\n"93',
    "foo\n1",
    "score,Score\n2,3",
    "score,website\n70",
  ])
    expect(() => rank(input)).toThrow();
});
it("supports both paths with the private ranking first", async () => {
  const v = await vault();
  await writeFile(join(dir, "Ranking.csv"), "score\n55");
  expect((await v.ranking()).value.low).toBe(1);
  await writeFile(join(dir, "Private", "Research", "Ranking.csv"), "\uFEFFScore / 100\n83");
  expect((await localSales(join(root, "Work")).ranking()).value.high).toBe(1);
});
it("refuses symlinks, hardlinks and malformed files without falling back to stale data", async () => {
  const v = await vault(),
    f = join(dir, "Private", "Research", "Ranking.csv"),
    alt = join(dir, "Ranking.csv");
  await writeFile(alt, "score\n85");
  await symlink(alt, f);
  await expect(v.ranking()).rejects.toThrow("access");
  await rm(f);
  await link(alt, f);
  await expect(v.ranking()).rejects.toThrow("access");
  await rm(f);
  await writeFile(f, "invalid data");
  await expect(v.ranking()).rejects.toThrow("format");
});
it("requires an explicit heartbeat and honors the stop flag", async () => {
  const v = await vault();
  const file = join(dir, "Data", "Relay-status.json");
  await writeFile(file, JSON.stringify({ last_catch_up: now }));
  expect((await v.health()).relay.issue).toBe("format");
  await writeFile(file, JSON.stringify({ heartbeat_utc: now }));
  expect(relayState((await v.health()).relay, Date.parse(now) + 300001)).toBe("Heartbeat overdue");
  await writeFile(join(dir, "Data", "Stop-relay.flag"), "");
  expect((await v.health()).relay.issue).toBe("stopped");
});
it("keeps booked, pending, unpriced and won USD separate", () => {
  const data = deals(
    [
      { id: "1", stage: "proposal", due: "2026-12-11", revenue: 500 },
      { id: "2", stage: "booked", due: "2026-12-15" },
      { id: "3", stage: "won", revenue: "42.12", offer_id: "BDS-01" },
      { id: "4", stage: "won", offer_id: "private@example.invalid" },
      { id: "5", stage: "lost", objection: "pricing" },
    ],
    "2026-12-15",
  );
  expect(data).toMatchObject({
    open: 2,
    booked: 1,
    proposal: 1,
    overdue: 1,
    today: 1,
    cents: 4212,
    won: 2,
    unpriced: 1,
    lost: 1,
    offers: [{ code: "BDS-01", won: 1, total: 1 }],
    reasons: [{ name: "Budget", count: 1 }],
  });
  expect(JSON.stringify(data)).not.toContain("private");
  expect(() =>
    deals([
      { id: "1", stage: "won" },
      { id: "1", stage: "won" },
    ]),
  ).toThrow("partial");
  expect(() => deals([{ stage: "won", id: "1", revenue: "4.001" }])).toThrow("format");
});
it("requires verified company outcomes with distinct keys across arms", () => {
  const company = {
    test: "maps",
    arm: "A",
    company_key: "test",
    contacted: true,
    booked: false,
    positive_human: true,
    won: false,
  };
  expect(results([company]).a.positive).toBe(1);
  expect(() => results([company, { ...company, arm: "B" }])).toThrow("partial");
  expect(() => results([{ ...company, positive_human: undefined }])).toThrow("partial");
  expect(rate(0, 0)).toBe("—");
});
it("does not invent absent or conflicting research counts", () => {
  const parsed = research(
    "| Brands | 12 |\nCompetitors: 5\nCompetitors: 4",
    "30 offer drafts\nBusinesses: 6",
  );
  expect(parsed).toMatchObject({ brands: 12, competitors: null, offers: 30, businesses: 6 });
  expect(() => research("Some text", "Run commands")).toThrow("format");
});
it("keeps a failed attempt distinct from the prior successful snapshot", async () => {
  const f = unpack([
    { source: "hold", attempted: now, success: now, as_of: now, metrics: { waiting: 3 }, issue: "partial" },
  ]);
  expect(f.hold.value?.waiting).toBe(3);
  expect(state(f.hold, "hold", Date.now())).toBe("Incomplete coverage");
  expect(state({ ...f.hold, issue: null }, "hold", Date.parse(now) + 3600001)).toBe("Sync overdue");
  expect(state(f.ranking, "ranking", Date.now())).toBe("Awaiting first sync");
  expect(
    (
      await capture("hold", async () => {
        throw Error("private");
      })
    ).issue,
  ).toBe("connection");
});
it("isolates source failures and checks each database write", async () => {
  const db = createMockDb((op) => ({ data: op.payload }));
  const source = readers("");
  source.campaigns = async () => ({ at: now, value: await readCampaigns(mock, names) });
  source.mail = async () => {
    throw Error("private error");
  };
  source.hold = async () => ({ at: now, value: { waiting: 2, private: "secret" } });
  const result = await collect(db as never, source);
  expect(result).toMatchObject({
    campaigns: "checked",
    mail: "connection",
    hold: "format",
    ranking: "config",
  });
  expect(db.__ops.length).toBe(7);
  expect(JSON.stringify(db.__ops)).not.toMatch(/private error|secret/);
});
