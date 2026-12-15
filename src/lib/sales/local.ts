import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { SalesError, schemas, offerCode, objections, type SalesDashboard } from "./model";
import { todayPT } from "../business-metrics";

const files = [
  "Private/Research/Ranking.csv",
  "Ranking.csv",
  "Private/Deals.json",
  "Private/Results.json",
  "Data/Relay-status.json",
  "Data/Stop-relay.flag",
  "Data/Mail-check.json",
  "Sales.md",
  "Sales.html",
  "Pipeline.md",
  "Offers.md",
  "Delivery.md",
] as const;
type File = (typeof files)[number];
export function localSales(root = process.env.OBSIDIAN_VAULT_PATH) {
  async function inspect(name: File) {
    if (!root || !path.isAbsolute(root) || !files.includes(name)) throw new SalesError("config");
    const real = await fs.realpath(root);
    const folder = path.join(
      real,
      path.basename(path.resolve(root)).toLowerCase() === "work" ? "" : "Work",
      "BrightOS",
      "Outreach",
    );
    const file = path.join(folder, name);
    const stat = await fs.lstat(file);
    if (
      !stat.isFile() ||
      stat.nlink !== 1 ||
      stat.isSymbolicLink() ||
      path.relative(file, await fs.realpath(file)) !== ""
    )
      throw new SalesError("access");
    if (stat.mtimeMs > Date.now() + 60000) throw new SalesError("format");
    return { stat, file, at: stat.mtime.toISOString() };
  }
  async function read(name: File) {
    const { stat, file, at } = await inspect(name);
    if (!stat.size || stat.size > 4 * 1024 * 1024) throw new SalesError("limit");
    const fd = await fs.open(file, "r");
    try {
      const current = await fd.stat();
      if (
        current.ino !== stat.ino ||
        current.dev !== stat.dev ||
        current.nlink !== 1 ||
        current.size !== stat.size ||
        current.mtimeMs !== stat.mtimeMs
      )
        throw new SalesError("access");
      const buf = Buffer.alloc(stat.size + 1);
      const { bytesRead } = await fd.read(buf, 0, buf.length, 0);
      if (bytesRead !== stat.size || (await fd.stat()).mtimeMs !== stat.mtimeMs)
        throw new SalesError("partial");
      return { at, text: buf.toString("utf8", 0, bytesRead).replace(/^\uFEFF/, "") };
    } finally {
      await fd.close();
    }
  }
  async function ranking() {
    let file;
    try {
      file = await read("Private/Research/Ranking.csv");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      file = await read("Ranking.csv");
    }
    return { at: file.at, value: rank(file.text) };
  }
  async function ledger(name: "deals" | "results") {
    const file = await read(name === "deals" ? "Private/Deals.json" : "Private/Results.json");
    const data = JSON.parse(file.text);
    return { at: file.at, value: name === "deals" ? deals(data) : results(data) };
  }
  async function intelligence() {
    const main = await read("Sales.md");
    const offers = await read("Offers.md");
    const values = research(main.text, offers.text);
    return { at: [main.at, offers.at].sort()[0], value: values };
  }
  async function health() {
    const relay: SalesDashboard["relay"] = { at: null, issue: null };
    try {
      try {
        await inspect("Data/Stop-relay.flag");
        relay.issue = "stopped";
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      }
      if (!relay.issue) {
        const d = JSON.parse((await read("Data/Relay-status.json")).text);
        const stamp =
          d.heartbeat_at ?? d.heartbeat_utc ?? d.last_heartbeat ?? d.heartbeat ?? d.last_heartbeat_utc;
        const parsed = z.iso.datetime({ offset: true }).safeParse(stamp);
        if (parsed.success) relay.at = new Date(parsed.data).toISOString();
        else relay.issue = "format";
        if (d.running === false || ["stopped", "offline", "failed"].includes(d.status))
          relay.issue = "stopped";
      }
    } catch (e) {
      relay.issue = fileError(e);
    }
    const times = await Promise.all(
      files
        .filter((n) => !n.endsWith(".flag") && !n.endsWith("Relay-status.json"))
        .map(async (name) => {
          const f = await inspect(name).catch(() => null);
          return { name, at: f?.stat.size ? f.at : null };
        }),
    );
    return { relay, files: times };
  }
  return { ranking, deals: () => ledger("deals"), results: () => ledger("results"), intelligence, health };
}
export function fileError(e: unknown) {
  if (e instanceof SalesError) return e.code;
  const code = (e as NodeJS.ErrnoException)?.code;
  return code === "ENOENT" ? "missing" : code === "EACCES" || code === "EPERM" ? "access" : "format";
}

// Parse quoted commas, CRLF and multiline cells locally. No free text leaves these reducers.
function csv(input: string) {
  const records: string[][] = [];
  let row: string[] = [],
    value = "",
    quoted = false,
    closed = false;
  for (let i = 0; i <= input.length; i++) {
    const c = input[i] ?? "\n";
    if (quoted) {
      if (c === '"' && input[i + 1] === '"') {
        value += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
        closed = true;
      } else value += c;
    } else if (c === "," || c === "\n" || c === "\r") {
      row.push(value.trim());
      value = "";
      closed = false;
      if (row.length > 180 || records.length > 20000) throw new SalesError("limit");
      if (c !== ",") {
        if (row.some(Boolean)) records.push(row);
        row = [];
        if (c === "\r" && input[i + 1] === "\n") i++;
      }
    } else if (c === '"' && !value && !closed) quoted = true;
    else if (closed || c === '"') throw new SalesError("format");
    else value += c;
  }
  if (quoted || !records.length) throw new SalesError("format");
  return records;
}
const norm = (x: string) =>
  x
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
export function rank(input: string) {
  const [header, ...rows] = csv(input);
  const h = header.map(norm);
  const col = (...names: string[]) => h.findIndex((x) => names.includes(x));
  const score = col(
    "score",
    "score100",
    "totalscore",
    "leadscore",
    "priorityscore",
    "opportunityscore",
    "scoreoutof100",
  );
  const div = col("division", "business", "lane", "segment", "market");
  const issue = col(
    "websiteissue",
    "websiteissues",
    "siteissue",
    "siteissues",
    "verifiedissue",
    "verifiedissues",
  );
  const qual = col("qualified", "isqualified", "qualification");
  if (score === -1 || new Set(h).size !== h.length) throw new SalesError("format");
  const r = {
    total: rows.length,
    high: 0,
    mid: 0,
    low: 0,
    issues: issue < 0 ? null : 0,
    qualified: qual < 0 ? null : 0,
    digital: div < 0 ? null : 0,
    corporate: div < 0 ? null : 0,
    executive: div < 0 ? null : 0,
  };
  for (const row of rows) {
    const cell = row[score]?.replace(/\s*\/\s*100$/, "");
    if (row.length !== header.length || !/^\d{1,3}(\.\d+)?$/.test(cell) || Number(cell) > 100)
      throw new SalesError("partial");
    if (Number(cell) >= 80) r.high++;
    else if (Number(cell) >= 60) r.mid++;
    else r.low++;
    if (
      r.issues !== null &&
      row[issue] &&
      !/^(?:none|no|0|false|unknown|n\/a|—|unverified|-)$/.test(row[issue].toLowerCase())
    )
      r.issues++;
    if (r.qualified !== null && /^(?:yes|true|1|qualified)$/i.test(row[qual])) r.qualified++;
    if (div >= 0) {
      const d = norm(row[div]);
      if (/^bds|^brightdigital|^trades/.test(d)) r.digital = (r.digital ?? 0) + 1;
      else if (/^(?:executive|execwellness)/.test(d)) r.executive = (r.executive ?? 0) + 1;
      else if (/^(?:corporate|corpwellness|hr|owners)/.test(d)) r.corporate = (r.corporate ?? 0) + 1;
    }
  }
  return schemas.ranking.parse(r);
}

type Data = Record<string, unknown>;
function table(data: unknown, name: string): Data[] {
  const obj = data as Data;
  const records = Array.isArray(data) ? data : (obj?.[name] ?? obj?.records ?? obj?.items ?? obj?.rows);
  if (!Array.isArray(records) || !records.every((r) => r && typeof r === "object" && !Array.isArray(r)))
    throw new SalesError("format");
  return records;
}
export function deals(data: unknown, today = todayPT()) {
  const seen = new Set<string>();
  const out = {
    open: 0,
    proposal: 0,
    booked: 0,
    won: 0,
    lost: 0,
    overdue: 0,
    today: 0,
    unscheduled: 0,
    cents: 0,
    unpriced: 0,
    dueDate: today,
  };
  const offers = new Map<string, { code: string; total: number; won: number }>();
  const reasons = new Map<(typeof objections)[number], number>();
  for (const d of table(data, "deals")) {
    const key =
      d.thread_key ??
      d.source_key ??
      d.deal_id ??
      d.id ??
      d.key ??
      d.thread_hash ??
      d.thread_id_hash ??
      d.source_id;
    if (typeof key !== "string" || !key.trim() || seen.has(key)) throw new SalesError("partial");
    seen.add(key);
    const stage = norm(String(d.stage ?? ""));
    // Only recognized offer codes and fixed categories cross the local boundary.
    const tag = offerCode.safeParse(
      String(d.offer_id ?? d.offer_code ?? d.offer ?? "")
        .trim()
        .toUpperCase(),
    );
    if (tag.success) {
      const o = offers.get(tag.data) ?? { code: tag.data, total: 0, won: 0 };
      o.total++;
      if (["won", "closedwon", "paid"].includes(stage)) o.won++;
      offers.set(tag.data, o);
    }
    const reason = norm(String(d.objection_category ?? d.objection ?? d.loss_reason ?? ""));
    if (reason && !["none", "unknown", "na", "no"].includes(reason)) {
      const name = /^(budget|price|pricing|cost|expensive)$/.test(reason)
        ? "Budget"
        : /^(timing|later|notnow)$/.test(reason)
          ? "Timing"
          : /^(provider|existingprovider|incumbent)$/.test(reason)
            ? "Existing provider"
            : /^(fit|notafit|poorfit)$/.test(reason)
              ? "Fit"
              : /^(authority|decisionmaker)$/.test(reason)
                ? "Authority"
                : "Other";
      reasons.set(name, (reasons.get(name) ?? 0) + 1);
    }
    if (["lost", "closedlost", "declined", "closed"].includes(stage)) {
      out.lost++;
      continue;
    }
    if (["won", "closedwon", "paid"].includes(stage)) {
      out.won++;
      const cents = d.revenue_cents ?? d.won_cents;
      const amount = d.revenue_usd ?? d.revenue ?? d.won_usd;
      if (cents == null && (amount == null || amount === "")) {
        out.unpriced++;
        continue;
      }
      if (cents != null && (!Number.isSafeInteger(cents) || Number(cents) < 0))
        throw new SalesError("format");
      if (cents == null && !/^\d+(\.\d{1,2})?$/.test(String(amount))) throw new SalesError("format");
      out.cents += cents != null ? Number(cents) : Math.round(Number(amount) * 100);
      continue;
    }
    if (
      ![
        "booked",
        "meetingbooked",
        "proposal",
        "proposalsent",
        "sentproposal",
        "open",
        "new",
        "interested",
        "positive",
        "inquiry",
        "discovery",
        "qualified",
        "followup",
        "contacted",
        "callbooked",
        "negotiation",
        "replied",
        "meeting",
      ].includes(stage)
    )
      throw new SalesError("format");
    out.open++;
    if (stage.includes("proposal")) out.proposal++;
    if (stage.includes("booked")) out.booked++;
    const due =
      d.follow_up ??
      d.followup ??
      d.next_followup ??
      d.next_follow_up ??
      d.follow_up_date ??
      d.followup_date ??
      d.next_action_date ??
      d.due;
    if (due == null || due === "") out.unscheduled++;
    else if (!z.iso.date().safeParse(due).success) throw new SalesError("format");
    else if (String(due) < today) out.overdue++;
    else if (due === today) out.today++;
  }
  return schemas.deals.parse({
    ...out,
    offers: [...offers.values()].sort((a, b) => b.won - a.won),
    reasons: [...reasons].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
  });
}
export function results(data: unknown) {
  const cohort = () => ({ companies: 0, contacted: 0, positive: 0, booked: 0, won: 0 });
  const out = { a: cohort(), b: cohort(), objections: 0 as number | null };
  const seen = new Set<string>();
  for (const d of table(data, "results")) {
    const key = d.company_key;
    const test = norm(String(d.test ?? ""));
    if (!test.includes("maps")) throw new SalesError("partial");
    if (typeof key !== "string" || !key || seen.has(key)) throw new SalesError("partial");
    seen.add(key);
    const arm = norm(String(d.arm ?? d.variant ?? d.cohort ?? ""));
    const row = ["a", "control", "acontrol", "mapsa"].includes(arm)
      ? out.a
      : ["b", "researched", "bresearched", "mapsb"].includes(arm)
        ? out.b
        : null;
    if (!row) throw new SalesError("format");
    row.companies++;
    const bool = (x: unknown) => {
      if (x !== true && x !== false && x !== 1 && x !== 0) throw new SalesError("partial");
      return Number(x);
    };
    const contacted = bool(d.contacted),
      positive = bool(d.positive_human ?? d.positive ?? d.positive_reply);
    if (positive > contacted || bool(d.booked ?? d.meeting_booked) > contacted || bool(d.won) > contacted)
      throw new SalesError("format");
    row.contacted += contacted;
    row.positive += positive;
    row.booked += bool(d.booked ?? d.meeting_booked);
    row.won += bool(d.won);
    if (!("objection" in d)) out.objections = null;
    else if (out.objections !== null && d.objection && !["none", "unknown"].includes(String(d.objection)))
      out.objections++;
  }
  return schemas.results.parse(out);
}
export function research(main: string, offers: string) {
  function metric(text: string, names: string) {
    const values = new Set<number>();
    for (const line of text.split(/\r?\n/)) {
      const s = line
        .replace(/[*_\x60]/g, "")
        .replace(/\s+/g, " ")
        .trim();
      const m =
        s.match(new RegExp("(?:^|[|·:#-] *)(" + names + ") *(?:[|:=–-] *)?(\\d{1,7})(?:$|[ |·.,])", "i")) ??
        s.match(new RegExp("(?:^|[|·:#-] *)(\\d{1,7}) +(" + names + ")(?:$|[ |·.,])", "i"));
      if (m) values.add(Number(m[2].match(/^\d+$/) ? m[2] : m[1]));
    }
    return values.size === 1 ? [...values][0] : null;
  }
  const data = {
    brands: metric(main, "brands(?: watched| tracked)?|brand watchlist"),
    competitors: metric(main, "competitors(?: watched| tracked)?|competitor watchlist"),
    signals: metric(main, "new signals|signals|new findings|material changes"),
    website: metric(main, "website (?:issues|findings)|site issues"),
    healthFlags: metric(main, "delivery flags|mail warnings"),
    offers: metric(offers, "offer drafts|draft offers|offers"),
    businesses: metric(offers, "businesses|divisions"),
    objections: metric(offers, "objections|objection drafts|objection responses"),
  };
  if (Object.values(data).every((x) => x === null)) throw new SalesError("format");
  return schemas.intelligence.parse(data);
}
