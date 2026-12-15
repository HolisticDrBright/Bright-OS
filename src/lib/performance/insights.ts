import {
  division,
  type Row,
  type Unit,
  type Feed,
  type Summary,
  type Review,
  type Touch,
  units,
  unitFor,
  fieldMap,
  label,
  show,
  stocks,
  directions,
  shift,
  sliceMonth,
  endMonth,
} from "./model";
import { type Entry, active } from "../planning";
export type Interval = "Day" | "Week" | "Month" | "Quarter";
export const cadence: Interval[] = ["Day", "Week", "Month", "Quarter"];
function edges(day: string, period: Interval) {
  const date = new Date(day);
  if (period === "Week") {
    const start = shift(day, -((date.getUTCDay() + 6) % 7));
    return [start, shift(start, 6)];
  }
  if (period === "Quarter") {
    date.setUTCMonth(Math.floor(date.getUTCMonth() / 3) * 3, 1);
    const start = date.toISOString().slice(0, 10);
    date.setUTCMonth(date.getUTCMonth() + 3, 0);
    return [start, date.toISOString().slice(0, 10)];
  }
  return period === "Month" ? [sliceMonth(day), endMonth(day)] : [day, day];
}
export function trends(rows: Row[], field: string, period: Interval, until: string, n = 8) {
  const data = rows.filter((r) => r.period !== "goal" && r.metrics[field] != null && r.through <= until);
  const result: { day: string; end: string; value: number | null; days: number; expected: number }[] = [];
  let point = until;
  for (let i = 0; i < n; i++) {
    const [day, end] = edges(point, period);
    point = shift(day, -1);
    const days = data.filter((r) => r.period === "day" && r.day >= day && r.day <= end);
    const expected = 1 + (Date.parse(end) - Date.parse(day)) / 86400000;
    const months = data.filter(
      (r) => r.period === "month" && r.day >= day && r.through <= end && r.through === endMonth(r.day),
    );
    const values = months.length === (period === "Month" ? 1 : period === "Quarter" ? 3 : -1) ? months : days;
    const complete = end <= until && (values === months || days.length === expected);
    const last = values.find((r) => r.through === end);
    const sum = values.reduce((s, r) => s + Math.round(r.metrics[field] * 100), 0) / 100;
    // Reach and distinct users cannot be summed across days or months.
    const distinct = ["reach", "active_users", "retained"].includes(field);
    const value = !complete
      ? null
      : distinct && values.length !== 1
        ? null
        : stocks.has(field)
          ? (last?.metrics[field] ?? null)
          : sum;
    result.unshift({ day, end, value, days: values === months ? expected : days.length, expected });
  }
  return result;
}
export const cards: Record<Unit, string[]> = {
  clinic: [
    "ga4.sessions",
    "ga4.appointment_page_view",
    "ga4.booking_route_click",
    "ga4.contact",
    "jane.new_patients",
    "practice_better.new_patients",
    "jane.held",
    "practice_better.held",
    "quality.returning",
    "quality.reviews",
    "ga4.booking_completed",
    "search.clicks",
    "jane.gross_usd",
    "practice_better.gross_usd",
  ],
  digital: [
    "sales.qualified",
    "sales.audits",
    "sales.proposals",
    "sales.contracts",
    "sales.recurring_usd",
    "sales.gross_usd",
  ],
  corporate: [
    "sellbird.verified_roles",
    "sales.workshops",
    "sales.proposals",
    "sales.contracts",
    "sales.gross_usd",
  ],
  executive: ["sales.qualified", "sales.discovery", "sales.enrollments", "sales.gross_usd"],
  dspiked: [
    "product.subscribers",
    "product.orders",
    "product.repeat_orders",
    "ga4.sessions",
    "sales.gross_usd",
  ],
  longevity: [
    "product.waitlist",
    "product.activated",
    "product.subscribers",
    "product.retained",
    "sales.recurring_usd",
  ],
  affiliate: [
    "affiliate.clicks",
    "affiliate.orders",
    "affiliate.earned_usd",
    "affiliate.paid_usd",
    "affiliate.promotions",
  ],
  software: [
    "product.milestones",
    "product.releases",
    "product.active_users",
    "product.subscribers",
    "sales.gross_usd",
  ],
  bright14: [
    "challenge.registrations",
    "challenge.participants",
    "challenge.completions",
    "challenge.bookings",
  ],
};
export function current(rows: Row[], field: string, month: string) {
  const period = rows.filter(
    (x) => x.period !== "goal" && x.day.startsWith(month) && x.metrics[field] != null,
  );
  const latest = period.sort(
    (a, b) => b.through.localeCompare(a.through) || b.period.localeCompare(a.period),
  )[0];
  if (!latest) return null;
  const days = period.filter((x) => x.period === "day");
  if (["reach", "active_users", "retained"].includes(field)) {
    const aggregate = period.find((x) => x.period === "month");
    if (aggregate)
      return {
        through: aggregate.through,
        value: aggregate.metrics[field],
        origin: aggregate.origin,
        single: false,
      };
    if (latest.day.slice(-2) !== "01") return null;
  }
  if (latest.period === "month" || stocks.has(field))
    return {
      through: latest.through,
      value: latest.metrics[field],
      origin: latest.origin,
      single: latest.period === "day",
    };
  const count = Number(latest.day.slice(-2));
  if (days.length !== count) {
    const base = period.find((x) => x.period === "month");
    if (!base) return null;
    const tail = days.filter((r) => r.day > base.through);
    if (tail.length !== count - Number(base.through.slice(-2)))
      return { through: base.through, value: base.metrics[field], origin: base.origin, single: false };
    return {
      through: latest.day,
      value:
        tail.reduce((n, r) => n + Math.round(100 * r.metrics[field]), Math.round(base.metrics[field] * 100)) /
        100,
      origin: latest.origin,
      single: false,
    };
  }
  return {
    through: latest.day,
    value: days.reduce((s, x) => s + Math.round(x.metrics[field] * 100), 0) / 100,
    origin: latest.origin,
    single: false,
  };
}
export function score(rows: Row[], business: Unit, month: string) {
  const group = rows.filter((x) => x.business === business);
  const keys = new Set(cards[business]);
  for (const row of group.filter((x) => x.period === "goal" && x.day.startsWith(month)))
    for (const key of Object.keys(row.metrics)) keys.add(row.feed + "." + key);
  const entries = Array.from(keys).map((k) => {
    const [s, field] = k.split("."),
      feed = s as Feed;
    const all = group.filter((r) => r.feed === feed),
      value = current(all, field, month);
    const goal = all.find((r) => r.period === "goal" && r.day.startsWith(month))?.metrics[field] ?? null;
    const lower = directions.has(field);
    const met = goal == null || !value ? null : lower ? value.value <= goal : value.value >= goal;
    return { key: k, feed, field, value, goal, met, lower };
  });
  entries.sort((a, b) => Number(!!b.value) - Number(!!a.value));
  const gaps = entries.filter((x) => x.goal !== null && x.value === null);
  const low = entries
    .filter((x) => x.met === false)
    .sort(
      (a, b) =>
        Math.abs(1 - b.value!.value / Math.max(1, b.goal!)) -
        Math.abs(1 - a.value!.value / Math.max(1, a.goal!)),
    )[0];
  const sample = entries.find((x) => x.value);
  const tip = gaps.length
    ? "Verify " + label(gaps[0].field).toLowerCase() + " before assessing the target."
    : low
      ? "Review " +
        label(low.field).toLowerCase() +
        " · " +
        show(low.value!.value, low.field) +
        " against " +
        show(low.goal, low.field) +
        " for the month."
      : !sample
        ? "Add the first " + label(entries[0].field).toLowerCase() + " reading."
        : !entries.some((x) => x.goal !== null)
          ? "Set a monthly target for " + label(sample.field).toLowerCase() + "."
          : "Keep monitoring the remaining month and review the next result.";
  return {
    business,
    entries,
    tip,
    observed: entries.filter((x) => x.value).length,
    goals: entries.filter((x) => x.goal !== null).length,
    met: entries.filter((x) => x.met).length,
  };
}
export function monthlyRows(months: Summary["monthly"]) {
  const out: Row[] = [];
  for (const m of months)
    for (const x of m.feeds) {
      const s = x.payload.source;
      if (s === "ghl") continue;
      out.push({
        business: s === "affiliate" ? "affiliate" : "clinic",
        feed: s === "gsc" ? "search" : s,
        day: x.month + "-01",
        through: x.payload.through,
        period: "month",
        origin: x.origin === "import" ? "operator" : x.origin,
        revision: x.revision,
        recorded_at: x.recorded_at,
        metrics: Object.fromEntries(Object.entries(x.payload.metrics).filter(([, v]) => v != null)) as Record<
          string,
          number
        >,
      });
    }
  return out;
}
export function reconcile(rows: Row[], months: Summary["monthly"]) {
  const warnings: string[] = [];
  const legacy = monthlyRows(months);
  for (const r of rows.filter((x) => x.period === "month")) {
    const older = legacy.find((x) => x.day === r.day && x.feed === r.feed && x.business === r.business);
    const daily = rows.filter(
      (x) =>
        x.business === r.business &&
        x.feed === r.feed &&
        x.period === "day" &&
        x.day >= r.day &&
        x.day <= r.through,
    );
    const prefix = units[r.business] + " · " + r.day.slice(0, 7) + " · " + r.feed;
    if (older && older.through !== r.through)
      warnings.push(prefix + " · Different reporting cutoffs. Compare the same end date.");
    for (const [key, n] of Object.entries(r.metrics)) {
      if (older?.through === r.through && older.metrics[key] != null && older.metrics[key] !== n)
        warnings.push(prefix + " · " + label(key) + " differs from Business.");
      if (
        !stocks.has(key) &&
        daily.length === Number(r.through.slice(-2)) &&
        daily.every((x) => x.metrics[key] != null) &&
        daily.reduce((a, r) => a + Math.round(100 * r.metrics[key]), 0) !== Math.round(100 * n)
      )
        warnings.push(prefix + " · " + label(key) + " differs from the daily sum.");
    }
  }
  for (const m of months) {
    if (!m.manual) continue;
    for (const x of m.feeds) {
      const s = x.payload.source;
      if (s !== "jane" && s !== "practice_better") continue;
      if (x.payload.through !== endMonth(x.payload.through)) continue;
      const a = m.manual.payload.rows[s === "jane" ? 0 : 1];
      [1, 2, 3, 4, 6, 7].forEach((i, k) => {
        const key = fieldMap.jane[k < 4 ? k : k + 2];
        const v = x.payload.metrics[key];
        if (a?.[i] !== "" && v != null && Number(a[i]) !== v)
          warnings.push(x.month + " · " + s + " · " + label(key) + " differs from manual entry.");
      });
    }
  }
  return [...new Set(warnings)];
}
export function combined(data: Summary) {
  const rows = [...data.rows];
  for (const m of monthlyRows(data.monthly)) {
    const prev = rows.find(
      (x) => x.business === m.business && x.feed === m.feed && x.period === "month" && x.day === m.day,
    );
    if (!prev) rows.push(m);
    else if (m.through > prev.through) rows[rows.indexOf(prev)] = m;
  }
  return rows;
}
export function linked(entries: Entry[], links: Touch[], threads: Summary["threads"]) {
  return entries.flatMap((e) => {
    const p = e.payload;
    if (p.kind !== "opportunity") return [];
    const l = links.find((x) => x.plan_id === e.id);
    const thread = l?.thread_key ? threads.find((t) => t.thread_key === l.thread_key) : undefined;
    const unit = unitFor(p.business);
    const invalid =
      !!l?.thread_key &&
      (!unit ||
        !thread ||
        division(unit) !== thread.division ||
        thread.category !== "Possible interest" ||
        thread.stage === "closed");
    return [{ entry: e, plan: p, unit: unitFor(p.business), link: l, invalid, thread }];
  });
}
export function attribution(list: ReturnType<typeof linked>) {
  const by = new Map<string, { count: number; won: number; valued: number; value: number; open: number }>();
  for (const { plan, link, invalid } of list) {
    const from = invalid ? "Review required" : (link?.origin ?? "Unattributed");
    const group = by.get(from) ?? { count: 0, won: 0, valued: 0, value: 0, open: 0 };
    group.count++;
    if (!invalid && plan.stage === "Won") {
      group.won++;
      if (plan.cents != null) group.valued++;
      group.value += plan.cents ?? 0;
    }
    if (active(plan)) group.open++;
    by.set(from, group);
  }
  return Array.from(by, ([name, g]) => ({ name, ...g }));
}
export function efficiency(runs: Summary["runs"], reviews: Review[]) {
  const names = [...new Set(runs.map((x) => x.slug))];
  return names.map((slug) => {
    const jobs = runs.filter((x) => x.slug === slug),
      feedback = reviews.filter(
        (x) => x.slug === slug && jobs.some((r) => Date.parse(r.ran_at) === Date.parse(x.ran_at)),
      );
    const saved = feedback.reduce((s, r) => s + r.minutes_before - r.minutes_after, 0);
    const useful = feedback.filter((x) => x.useful).length;
    const failed = jobs.filter((j) => ["partial", "failed"].includes(j.outcome)).length;
    const recommendation = failed
      ? "Check failures first"
      : feedback.length < 3
        ? "Review more runs"
        : saved <= 0
          ? "Simplify this task"
          : useful * 2 < feedback.length
            ? "Consider a lower frequency"
            : "Keep measuring";
    return {
      slug,
      total: jobs.length,
      failed,
      quiet: jobs.filter((j) => j.outcome === "no_update").length,
      reviewed: feedback.length,
      useful,
      saved,
      opportunities: feedback.reduce((n, r) => n + r.opportunities, 0),
      recommendation,
    };
  });
}
export const heartbeat = (last: string | undefined, now: number) =>
  !last
    ? "Awaiting first check"
    : !Number.isFinite(Date.parse(last))
      ? "Check clock"
      : now - Date.parse(last) > 720000
        ? "Check overdue"
        : Date.parse(last) > now + 60000
          ? "Check clock"
          : "Reporting";
export function collectNet(rows: Row[], unit: Unit, month: string) {
  const feeds = unit === "clinic" ? ["jane", "practice_better"] : ["sales"];
  const parts = feeds.map((f) => {
    const selected = rows.filter((x) => x.business === unit && x.feed === f);
    const g = current(selected, "gross_usd", month),
      r = current(selected, "refunds_usd", month);
    return g && r && r.through === g.through
      ? { value: Math.round(100 * g.value) - Math.round(100 * r.value), through: g.through }
      : null;
  });
  if (parts.some((p) => !p) || new Set(parts.map((x) => x?.through)).size !== 1) return null;
  return { value: parts.reduce((s, p) => s + p!.value, 0) / 100, through: parts[0]!.through };
}
