import { createHash } from "node:crypto";
import { campaigns, domainName, SalesError, schemas, type Campaign } from "./model";

// Match stable provider IDs even after renames. Never publish IDs or campaign names.
const pins = {
  hold: "f277cd9319c0aefa9c2b7865d76d3775c5574c450b2259ad09978e712408c2f7",
  hr: "6deced5fe4ece260e3ff75bb681b7476bec7269567e29fb4c44bd761e5c78c2e",
  owners: "fc9894399c7648c1463ac6844e484da7f61a3a716e2c0f53c8472cc2e675563d",
  overview: "d738d403638bc02c04301fc29ecd4caaeb7263cfb16e9cefcce56611a5d76145",
  mapB: "9ad58111fc21cd107d5e9c4e515f69572eeadd0685ab899f5820f736e6b7bd3f",
  corporate: "18b53f27fdee21d108a0ab587b35dfb2bf2f0324c4fc2b5b7af222413f68e5ec",
  executive: "d65401f8dc13b22769c03317087c504effc3b10efba47362d38838547c115a5b",
  trades: "0edbc46e43abd4679a1aeb1c801e9d6b8fe3e189a28c0849207e9870203862b1",
  mapA: "0916fd44b33b5ea2483233fe472b1b9643fb0ff9fd32924aaa9616d2a7abda2a",
  review: "6dde5a98010bb8515c6a87edc320c86716f829cdeb461a93c1822435822b9c69",
};
export const fingerprint = (id: string) => createHash("sha256").update(id.toLowerCase()).digest("hex");
type Row = Record<string, unknown>;
type Endpoint = "campaigns" | "campaigns/analytics/overview" | "accounts" | "leads/list";
export type Read = (endpoint: Endpoint, params: Record<string, string>) => Promise<Row>;

export const instantly: Read = async (endpoint, params) => {
  const token = process.env.INSTANTLYAI_API || process.env.INSTANTLY_API_KEY;
  if (!token) throw new SalesError("config");
  // Instantly's list operation is a POST with a search body. No writes are supported here.
  const search = endpoint === "leads/list";
  const url =
    "https://api.instantly.ai/api/v2/" + endpoint + (search ? "" : "?" + new URLSearchParams(params));
  const r = await fetch(url, {
    method: search ? "POST" : "GET",
    headers: { Authorization: "Bearer " + token, ...(search ? { "Content-Type": "application/json" } : {}) },
    body: search ? JSON.stringify({ ...params, limit: 100 }) : undefined,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok)
    throw new SalesError(
      r.status === 429 ? "limit" : [401, 403].includes(r.status) ? "access" : "connection",
    );
  return r.json();
};
async function paged(
  read: Read,
  endpoint: Exclude<Endpoint, "campaigns/analytics/overview">,
  params: Record<string, string>,
  consume: (row: Row) => void,
) {
  let cursor = "";
  const seen = new Set<string>();
  for (let i = 0; i < 30; i++) {
    const r = await read(endpoint, {
      ...params,
      limit: "100",
      ...(cursor ? { starting_after: cursor } : {}),
    });
    if (!Array.isArray(r.items) || r.items.length > 100) throw new SalesError("format");
    for (const x of r.items) {
      if (!x || typeof x !== "object") throw new SalesError("format");
      consume(x);
    }
    const next = r.next_starting_after;
    if (next == null || next === "") return;
    if (typeof next !== "string" || seen.has(next) || !r.items.length) throw new SalesError("partial");
    seen.add(next);
    cursor = next;
  }
  throw new SalesError("limit");
}

export function aggregateCampaigns(rows: { key: Campaign; status: unknown; stats: Row }[], extra: number) {
  return schemas.campaigns.parse({
    extra,
    rows: rows.map(({ key, status, stats: s }) => ({
      key,
      status,
      sent: s.emails_sent_count,
      contacted: s.contacted_count,
      replies: s.reply_count,
      automatic: s.reply_count_automatic,
      bounces: s.bounced_count,
      unsubscribed: s.unsubscribed_count,
      interested: s.total_interested,
      booked: s.total_meeting_booked,
      won: s.total_closed,
    })),
  });
}
export async function readCampaigns(read = instantly, match: Readonly<Record<Campaign, string>> = pins) {
  const found = new Map<Campaign, { id: string; status: unknown }>();
  let extra = 0;
  await paged(read, "campaigns", {}, (c) => {
    if (typeof c.id !== "string" || !c.id) throw new SalesError("partial");
    const hash = fingerprint(c.id);
    const key = campaigns.find((k) => match[k] === hash);
    if (!key) {
      extra++;
      return;
    }
    if (found.has(key)) throw new SalesError("partial");
    found.set(key, { id: c.id, status: c.status });
  });
  if (found.size !== campaigns.length) throw new SalesError("partial");
  // The bulk analytics endpoint silently omits campaigns with no activity.
  const rows = [];
  for (const [key, { id, status }] of found) {
    const stats = await read("campaigns/analytics/overview", { id });
    if (stats.campaign_id != null && stats.campaign_id !== id) throw new SalesError("partial");
    rows.push({ key, status, stats });
  }
  return aggregateCampaigns(rows, extra);
}

export async function readMail(read = instantly) {
  const domains = (process.env.BRIGHT_SALES_DOMAINS ?? "")
    .toLowerCase()
    .split(",")
    .map((d) => d.trim());
  if (
    domains.length !== 4 ||
    new Set(domains).size !== 4 ||
    domains.some((x) => !domainName.safeParse(x).success)
  )
    throw new SalesError("config");
  const rows = domains.map((key) => ({ key, total: 0, active: 0, warming: 0, score: 100 as number | null }));
  const seen = new Set<string>();
  await paged(read, "accounts", {}, (a) => {
    if (typeof a.email !== "string" || !a.email.includes("@")) throw new SalesError("format");
    const email = a.email.toLowerCase();
    const row = rows.find((x) => email.endsWith("@" + x.key));
    if (!row) return;
    if (seen.has(email) || !Number.isInteger(a.status) || !Number.isInteger(a.warmup_status))
      throw new SalesError("partial");
    seen.add(email);
    row.total++;
    row.active += Number(a.status === 1);
    row.warming += Number(a.warmup_status === 1);
    const s = a.stat_warmup_score;
    row.score =
      row.score !== null && typeof s === "number" && s >= 0 && s <= 100
        ? Math.floor(Math.min(row.score, s))
        : null;
  });
  if (rows.some((r) => !r.total)) throw new SalesError("partial");
  return schemas.mail.parse(rows);
}
export async function readHold(
  read = instantly,
  id = process.env.BRIGHT_SALES_HOLD_LIST_ID,
  pin = pins.review,
) {
  if (!id || fingerprint(id) !== pin) throw new SalesError("config");
  const seen = new Set<string>();
  await paged(read, "leads/list", { list_id: id }, (x) => {
    if (x.list_id !== id || typeof x.id !== "string" || !x.id || seen.has(x.id))
      throw new SalesError("partial");
    seen.add(x.id);
  });
  return schemas.hold.parse({ waiting: seen.size });
}
