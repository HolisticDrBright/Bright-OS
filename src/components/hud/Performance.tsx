"use client";
import { useState, useEffect, type ReactNode } from "react";
import type { ViewCtx } from "./BrightOS";
import { PlanningNotice, usePrivate } from "./Workflow";
import { isReport, roster, role } from "@/lib/relay";
import { groups, state, total } from "@/lib/sales/model";
import { active, forecast } from "@/lib/planning";
import {
  cash,
  show,
  label,
  units,
  sources,
  unitKeys,
  b2b,
  division,
  unitFor,
  forUnit,
  fieldMap,
  concern,
  shift,
  endMonth,
  type Unit,
  type Feed,
  type Summary,
  type Row,
} from "@/lib/performance/model";
import {
  collectNet,
  combined,
  score,
  current,
  trends,
  cadence,
  linked,
  attribution,
  reconcile,
  heartbeat,
  efficiency,
  type Interval,
} from "@/lib/performance/insights";
import { LinkSource, Feedback, Measurements } from "./performance-editors";
import "./performance.css";
import { CampaignLinks } from "./CampaignLinks";

const views = ["Scorecards", "Watchdog", "Leads", "Marketing", "Trends", "Team", "Inputs"] as const;
type Page = (typeof views)[number];
type Props = { data: Summary; ctx: ViewCtx; reload: () => void };
type Focus = Props & { unit: Unit; month: string; rows: Row[]; edit: (feed: Feed, goal?: boolean) => void };
const stamp = (s?: string | null) =>
  !s
    ? "—"
    : new Date(s).toLocaleString("en-US", {
        timeZone: "America/Los_Angeles",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
const short = (day: string) =>
  new Date(day).toLocaleString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
function Stat({ title, value, sub }: { title: string; value: ReactNode; sub: ReactNode }) {
  return (
    <section className="s-metric">
      <small>{title}</small>
      <b>{value ?? "—"}</b>
      <span>{sub}</span>
    </section>
  );
}
function Line({ name, value, hint }: { name: ReactNode; value: ReactNode; hint?: string }) {
  return (
    <div className="s-line">
      <span>
        {name}
        {hint && <small>{hint}</small>}
      </span>
      <b>{value ?? "—"}</b>
    </div>
  );
}
export default function Performance(ctx: ViewCtx) {
  const { data, failed, reload } = usePrivate<Summary>("/api/performance");
  const [page, go] = useState<Page>("Scorecards"),
    [unit, choose] = useState<Unit>("clinic"),
    [period, set] = useState(""),
    [settings, start] = useState<{ feed: Feed; goal: boolean }>({ feed: "ga4", goal: false });
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) reload();
    };
    const timer = setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [reload]);
  if (!data)
    return (
      <main className="ex flow">
        <section>
          {failed
            ? "Performance unavailable. Check operator access and the database connection."
            : "Reading verified totals…"}{" "}
          <button onClick={reload}>Retry</button>
        </section>
      </main>
    );
  const month = period || data.today.slice(0, 7);
  const edit = (feed: Feed, goal = false) => {
    start({ feed, goal });
    go("Inputs");
  };
  const props = { ctx, data, unit, month, rows: combined(data), edit, reload };
  const pulse = data.pulses[0],
    clock = heartbeat(pulse?.checked_at, Date.now());
  const issues = data.coverage.jobs.filter((x) => concern(x.status)).length;
  const warnings = reconcile(data.rows, data.monthly).filter((x) => x.includes(month));
  return (
    <main className="ex flow sales performance">
      <div className="ex-wrap">
        <header>
          <div>
            <small>BRIGHT OS / PERFORMANCE</small>
            <h1>
              {page === "Scorecards"
                ? "Business scorecards"
                : page === "Team"
                  ? "Team & automation impact"
                  : page === "Leads"
                    ? "Lead sources & outcomes"
                    : page === "Marketing"
                      ? "Marketing & conversion"
                      : page === "Trends"
                        ? "Trends & forecast"
                        : page === "Inputs"
                          ? "Data & targets"
                          : "Automation watchdog"}
            </h1>
          </div>
          <div className="flow-line">
            <button onClick={() => go("Watchdog")}>
              <span className={clock === "Reporting" ? "s-ok" : "warn"}>● {clock}</span> ·{" "}
              {data.coverage.jobs.length ? issues : "—"} {issues === 1 ? "flag" : "flags"}
            </button>
            <button
              onClick={() => {
                reload();
                ctx.store.reload();
              }}
            >
              Refresh<span className="p-asof"> · {stamp(data.now)} PT</span>
            </button>
          </div>
        </header>
        <nav className="s-nav" aria-label="Performance views">
          {views.map((name) => (
            <button key={name} aria-pressed={name === page} onClick={() => go(name)}>
              {name}
            </button>
          ))}
        </nav>
        {failed && <p role="alert">Refresh failed. Showing the last available snapshot.</p>}
        {data.gaps.length > 0 && <p role="alert">Check coverage · {data.gaps.join(" · ")}</p>}
        {!["Watchdog", "Team", "Leads"].includes(page) && (
          <div className="filters p-bar">
            <label>
              Business
              <select value={unit} onChange={(e) => choose(e.target.value as Unit)}>
                {unitKeys.map((x) => (
                  <option value={x} key={x}>
                    {units[x]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Reporting month
              <input
                type="month"
                value={month}
                min={shift(data.today, -549).slice(0, 7)}
                max="2099-12"
                onChange={(e) => {
                  if (!e.target.value || /^20\d\d-(0[1-9]|1[0-2])$/.test(e.target.value)) set(e.target.value);
                }}
              />
            </label>
            {page !== "Inputs" && (
              <button onClick={() => edit(score(props.rows, unit, month).entries[0].feed)}>
                Add reading
              </button>
            )}
            <small>Pacific time · — means unconfirmed</small>
          </div>
        )}
        {warnings.length > 0 && !["Watchdog", "Team", "Leads"].includes(page) && (
          <details className="warn">
            <summary>
              {warnings.length} reconciliation checks for {month}
            </summary>
            {warnings.map((x) => (
              <p key={x}>{x}</p>
            ))}
          </details>
        )}
        {page === "Scorecards" && <Scorecards {...props} choose={choose} go={go} />}
        {page === "Watchdog" && <Watch {...props} />}
        {page === "Leads" && <Leads {...props} />}
        {page === "Marketing" && <Marketing {...props} />}
        {page === "Trends" && <Trends key={unit} {...props} />}
        {page === "Team" && <Team {...props} />}
        {page === "Inputs" && (
          <Measurements key={unit + month} {...props} initial={settings.feed} goal={settings.goal} />
        )}
      </div>
    </main>
  );
}
function Scorecards({
  ctx,
  data,
  unit,
  month,
  rows,
  choose,
  go,
  edit,
}: Focus & { choose: (x: Unit) => void; go: (x: Page) => void }) {
  const cards = unitKeys.map((b) => score(rows, b, month));
  const focus = cards.find((c) => c.business === unit)!;
  const revenue = collectNet(rows, unit, month);
  const available = focus.entries.find((x) => x.value);
  const target = focus.entries.find((x) => x.goal != null) ?? available ?? focus.entries[0];
  return (
    <div className="p-board">
      <section className="p-list">
        <small>PORTFOLIO / {cards.filter((x) => x.observed > 0).length} OF 9 REPORTING</small>
        {cards.map((card) => (
          <button
            key={card.business}
            aria-pressed={card.business === unit}
            onClick={() => choose(card.business)}
          >
            <span>
              {units[card.business]}
              <small>
                {card.observed ? card.observed + " recorded · " + card.goals + " targets" : "Awaiting data"}
              </small>
            </span>
            <span
              className="p-dots"
              aria-label={card.observed + " of " + card.entries.length + " indicators recorded"}
            >
              {card.entries.map((x) => (
                <i key={x.key} className={x.met ? "hit" : x.value ? "filled" : ""} />
              ))}
            </span>
          </button>
        ))}
      </section>
      <div>
        <section className="ex-hero">
          <small>
            {month} / {focus.observed} OF {focus.entries.length} MEASURES
          </small>
          <h2>{units[unit]}</h2>
          {available && (
            <div className="p-steps">
              {focus.entries
                .filter((x) => x.value)
                .slice(0, 3)
                .map((x) => (
                  <div key={x.key}>
                    <small>{label(x.field)}</small>
                    <b>{show(x.value?.value, x.field)}</b>
                    <small>
                      {sources[x.feed]} · {short(x.value!.through)}
                    </small>
                  </div>
                ))}
            </div>
          )}
          <CampaignTotals data={data} unit={unit} />
          <p>{focus.tip}</p>
          <nav>
            <button onClick={() => edit(target.feed, true)}>Set targets</button>
            <button onClick={() => go("Trends")}>View trends</button>
            <button
              onClick={() =>
                ctx.delegate({
                  to: "Alyssa",
                  title: "Verify " + units[unit] + " totals",
                  body:
                    month + " · " + focus.tip + " Check existing records first. Use aggregate counts only.",
                  criteria: "Confirm source, reporting cutoff and reconciled totals or explain the gap.",
                })
              }
            >
              Draft handoff
            </button>
          </nav>
        </section>
        <section>
          <div className="flow-line">
            <h2>Monthly results</h2>
            <small>
              {focus.goals ? focus.met + " of " + focus.goals + " targets met to date" : "No goals set"}
            </small>
          </div>
          {focus.entries.map((x) => (
            <div className="p-kpi" key={x.key}>
              <button onClick={() => edit(x.feed)}>
                {label(x.field)}
                <small>{sources[x.feed]}</small>
              </button>
              <span>
                {show(x.value?.value, x.field)}
                <small>
                  {x.value ? (x.value.single ? "As of " : "Through ") + short(x.value.through) : "No total"}
                </small>
              </span>
              <button
                aria-label={"Goal for " + sources[x.feed] + " " + label(x.field)}
                onClick={() => edit(x.feed, true)}
              >
                {x.goal == null ? "Set goal" : (x.lower ? "≤ " : "≥ ") + show(x.goal, x.field)}
                {x.goal != null && (
                  <small className={x.met ? "s-ok" : ""}>
                    {x.met == null ? "Unknown" : x.met ? "Met to date" : "Review"}
                  </small>
                )}
              </button>
            </div>
          ))}
          {unit !== "affiliate" && (
            <Line
              name="Net collections"
              hint={
                revenue
                  ? "Gross less refunds through " + revenue.through
                  : "Requires matched gross and refunds" +
                    (unit === "clinic" ? " for both booking systems" : "")
              }
              value={revenue ? cash(revenue.value) : null}
            />
          )}
          <p>
            Each bar at left represents one measure. Blue indicates data and green indicates a target met so
            far. Monthly totals use complete coverage through the displayed date.
          </p>
        </section>
      </div>
    </div>
  );
}
function Watch({ ctx, data }: Props) {
  const c = data.coverage,
    p = data.pulses[0];
  const yes = (v: boolean | null) => (v === null ? "Unknown" : v ? "Verified" : "Check required");
  const jobs = [...c.jobs].sort((a, b) => Number(concern(b.status)) - Number(concern(a.status)));
  return (
    <>
      <div className="s-metrics">
        <Stat
          title="WATCHDOG"
          value={heartbeat(p?.checked_at, Date.now())}
          sub={p ? stamp(p.checked_at) + " PT" : "Start the local worker"}
        />
        <Stat
          title="SCHEDULE FLAGS"
          value={jobs.length ? jobs.filter((x) => concern(x.status)).length : null}
          sub={jobs.length + " active schedules"}
        />
        <Stat title="HANDOFFS OVERDUE" value={c.overdue} sub={(c.review ?? "—") + " ready for review"} />
        <Stat title="SALES FEED GAPS" value={c.sourceIssues} sub="See Sales for details" />
      </div>
      <div className="flow-grid">
        <section>
          <small>SUPERVISOR CHECK</small>
          <h2>Handoff evidence</h2>
          <Line name="Awaiting acknowledgment" value={c.pending} />
          <Line name="Acknowledged" value={c.acknowledged} />
          <Line name="Result awaiting review" value={c.review} />
          <Line name="Verified exchanges" value={c.verified} />
          <Line name="Closed with incomplete evidence" value={c.unverified} />
          <p>
            Verification requires a matching recipient acknowledgment, dated result and subsequent supervisor
            review. Older closed tasks stay closed.
          </p>
          <button onClick={() => ctx.goTab("analytics")}>Review handoffs</button>
        </section>
        <section>
          <small>LOCAL CHECKS</small>
          <h2>Files & connections</h2>
          <Line name="Expected morning brief" value={yes(c.brief)} />
          <Line name="Outreach relay" value={yes(c.relay)} />
          <Line name="Three-division inbox coverage" value={yes(c.inbox)} />
          <Line name="GoHighLevel · Google" value={p ? p.ghl + " · " + p.google : null} />
          <Line name="New readings · rejected" value={p ? p.imported + " · " + p.rejected : null} />
          <p>
            Checks run every five minutes while the launcher is open. Provider status reflects the last hourly
            attempt for configured sources. Off means no configured source.
          </p>
          <button onClick={() => ctx.goTab("sales")}>Sales health</button>
        </section>
      </div>
      <section>
        <div className="flow-line">
          <h2>Run evidence · Pacific</h2>
          <button onClick={() => ctx.goTab("control")}>Open automations</button>
        </div>
        <p>
          Missing provider evidence requires checking the original scheduler. A receipt alone cannot prove a
          file was written.
        </p>
        <div className="p-scroll">
          <table>
            <thead>
              <tr>
                <th>Automation</th>
                <th>Evidence</th>
                <th>Due</th>
                <th>Last run</th>
                <th>Last success</th>
                <th>Next</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j.slug}>
                  <td>
                    {j.title}
                    <small>{j.owner}</small>
                  </td>
                  <td className={concern(j.status) ? "warn" : j.status === "Successful" ? "s-ok" : ""}>
                    {j.status}
                  </td>
                  {[j.due, j.at, j.success, j.next].map((t, i) => (
                    <td key={i}>{stamp(t)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {jobs.some((j) => concern(j.status)) && (
          <button
            onClick={() =>
              ctx.delegate({
                to: "Cowork",
                title: "Check missing automation evidence",
                body: "Compare the flagged schedules with provider history and expected outputs. Read only. Do not change schedules or rerun work.",
                criteria: "Return the dated receipt, output path and smallest unresolved check for each gap.",
              })
            }
          >
            Draft verification request
          </button>
        )}
      </section>
      <details>
        <summary>Last 12 local checks</summary>
        {data.pulses.map((x) => (
          <Line
            key={x.checked_at}
            name={stamp(x.checked_at)}
            value={x.imported + " added · " + x.rejected + " rejected"}
            hint={"GHL " + x.ghl + " · Google " + x.google}
          />
        ))}
      </details>
    </>
  );
}

function CampaignTotals({ data, unit }: { data: Summary; unit: Unit }) {
  if (!b2b.some((x) => x === unit)) return null;
  const feed = data.coverage.campaigns;
  const records = feed?.value?.rows.filter((r) => groups[r.key] === division(unit));
  if (!records?.length) return <p>Campaign totals unavailable. Check Sales for coverage.</p>;
  const status = state(feed, "campaigns", Date.parse(data.now));
  return (
    <div className="p-outreach">
      <small className={status === "Checked" ? "s-ok" : "warn"}>
        INSTANTLY / {stamp(feed.asOf)} PT · {status}
      </small>
      <div className="p-steps">
        {(
          [
            ["sent", "Sent"],
            ["bounces", "Bounces"],
            ["unsubscribed", "Unsubscribes"],
            ["interested", "Marked interested"],
          ] as const
        ).map(([key, title]) => (
          <div key={key}>
            <small>{title}</small>
            <b>{show(total(records, key), key)}</b>
          </div>
        ))}
      </div>
      <p>
        All-time counts across {records.length} campaigns. Review replies in Unibox before qualifying
        interest. These counts stay separate from monthly results.
      </p>
    </div>
  );
}
function Leads({ ctx, data, rows, reload }: Focus) {
  const [unit, pick] = useState<(typeof b2b)[number]>("digital");
  const [source, filter] = useState("");
  const list = linked(ctx.store.data?.plans ?? [], data.touches, data.threads).filter((x) => x.unit === unit);
  const tally = attribution(list);
  const items = list.filter(
    (x) => !source || (x.invalid ? "Review required" : (x.link?.origin ?? "Unattributed")) === source,
  );
  const stats = rows.filter((x) => x.business === unit && x.feed === "sellbird");
  const m = data.today.slice(0, 7);
  const get = (field: string) => current(stats, field, m);
  const inbox = get("inbox"),
    tests = get("placement_tests");
  const rate =
    inbox && tests && tests.through === inbox.through && tests.value > 0
      ? ((100 * inbox.value) / tests.value).toFixed(1) + "%"
      : "—";
  const draft =
    unit === "digital"
      ? "a website audit outline"
      : unit === "executive"
        ? "a discovery call outline"
        : "a workshop outline";
  return (
    <>
      <PlanningNotice store={ctx.store} />
      <nav className="s-nav">
        {b2b.map((b) => (
          <button
            key={b}
            aria-pressed={unit === b}
            onClick={() => {
              pick(b);
              filter("");
            }}
          >
            {units[b]}
          </button>
        ))}
      </nav>
      <div className="flow-grid">
        <section>
          <CampaignTotals data={data} unit={unit} />
          <small>PIPELINE / ALL TIME</small>
          <h2>First-touch attribution</h2>
          <p>
            Count each opportunity once. Assisted sources share context. Won value is recorded deal value and
            stays separate from collected revenue.
          </p>
          {tally.length ? (
            <div className="p-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Origin</th>
                    <th>Deals</th>
                    <th>Open</th>
                    <th>Won</th>
                    <th>Known value</th>
                  </tr>
                </thead>
                <tbody>
                  {tally.map((t) => (
                    <tr key={t.name}>
                      <td>
                        <button
                          aria-pressed={source === t.name}
                          onClick={() => filter(t.name === source ? "" : t.name)}
                        >
                          {t.name}
                        </button>
                      </td>
                      <td>{t.count}</td>
                      <td>{t.open}</td>
                      <td>{t.won}</td>
                      <td>{t.won && t.valued === t.won ? cash(t.value / 100) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>
              No matching opportunity in this view. Add a verified opportunity in Pipeline and return to
              record its source.
            </p>
          )}
          <nav>
            <button onClick={() => ctx.goTab("pipeline")}>Manage pipeline</button>
            <button onClick={() => ctx.goTab("sales")}>Research & campaigns</button>
          </nav>
          <h3>Current GHL stages</h3>
          <p>Pipeline snapshot across all dates. Counts stay separate until matched.</p>
          {["open", "won", "lost"].map((k) => {
            const v = current(
              rows.filter((x) => x.business === unit && x.feed === "ghl"),
              k,
              m,
            );
            return <Line key={k} name={label(k)} value={show(v?.value, k)} hint={v?.through} />;
          })}
        </section>
        <section>
          <small>SELLBIRD / {m}</small>
          <h2>Placement & offers</h2>
          <Line name="Inbox placement" value={rate} hint="Confirmed inbox placements ÷ measured tests" />
          {fieldMap.sellbird.map((k) => {
            const v = get(k);
            return <Line key={k} name={label(k)} hint={v?.through} value={show(v?.value, k)} />;
          })}
          <p>Requires verified aggregate readings. Sender warmup scores cannot establish inbox placement.</p>
        </section>
      </div>
      <section>
        <div className="flow-line">
          <h2>Opportunities · {items.length}</h2>
          {source && <button onClick={() => filter("")}>Clear {source}</button>}
        </div>
        {items.map((item) => (
          <details key={item.entry.id}>
            <summary>
              {item.plan.title} · {item.plan.stage}
              <small>
                {item.plan.owner} · due {item.plan.due} ·{" "}
                {item.invalid
                  ? "Recheck source"
                  : item.link
                    ? [item.link.origin, ...item.link.via].join(" → ")
                    : "Unattributed"}
              </small>
            </summary>
            <p>{item.plan.next}</p>
            <LinkSource key={item.entry.id} item={item} data={data} reload={reload} />
            {active(item.plan) && !item.invalid && (
              <button
                onClick={() =>
                  ctx.delegate({
                    to: "Cowork",
                    title: "Prepare " + draft,
                    body:
                      units[unit] +
                      " · internal opportunity " +
                      item.entry.id +
                      ". Verify the request and eligibility in authorized sources first. Prepare " +
                      draft +
                      " for supervisor review. No outreach or invented claims.",
                    criteria:
                      "Confirm the stated need, source, scope and discovery questions. If interest is ambiguous, stop and flag it.",
                  })
                }
              >
                Draft offer handoff
              </button>
            )}
          </details>
        ))}
      </section>
    </>
  );
}
function Marketing({ rows, unit, month, edit, ctx, data }: Focus) {
  const all = rows.filter((x) => x.business === unit);
  const get = (feed: Feed, k: string) =>
    current(
      all.filter((x) => x.feed === feed),
      k,
      month,
    );
  const net = collectNet(rows, unit, month);
  const cost = get("sales", "costs_usd");
  const ratio = (feed: Feed, num: string, den: string) => {
    const n = get(feed, num),
      d = get(feed, den);
    return n && d && d.through === n.through && d.value > 0
      ? ((100 * n.value) / d.value).toFixed(2) + "%"
      : "—";
  };
  const profit = cost && net && net.through === cost.through ? cash(net.value - cost.value) : "—";
  const order: Feed[] = [
    "ga4",
    "search",
    "organic",
    "ghl",
    "jane",
    "practice_better",
    "challenge",
    "product",
    "affiliate",
    "instagram",
    "email",
    "sales",
    "quality",
    "sellbird",
  ];
  return (
    <>
      <div className="s-metrics">
        <Stat title="SEARCH CTR" value={ratio("search", "clicks", "impressions")} sub="Search Console" />
        <Stat title="INSTAGRAM SAVE RATE" value={ratio("instagram", "saves", "reach")} sub="Saves ÷ reach" />
        <Stat title="INSTAGRAM SHARE RATE" value={ratio("instagram", "shares", "reach")} sub="Shares ÷ reach" />
        <Stat
          title="NET COLLECTIONS"
          value={net ? cash(net.value) : null}
          sub={net ? "Through " + net.through : "Requires matching receipts"}
        />
        <Stat title="AFTER ENTERED COSTS" value={profit} sub="Net collections less costs" />
      </div>
      <CampaignLinks key={unit} unit={unit} day={data.today} />
      <section className="ex-hero">
        <small>CONVERSION / {units[unit]}</small>
        <h2>From visit to outcome</h2>
        <div className="p-steps">
          {[
            "sessions",
            "appointment_page_view",
            "booking_route_click",
            "contact",
            "booking_completed",
            "purchase",
          ].map((k) => {
            const v = get("ga4", k);
            return (
              <div key={k}>
                <small>{label(k)}</small>
                <b>{show(v?.value, k)}</b>
                <small>{v?.through ?? "No reading"}</small>
              </div>
            );
          })}
        </div>
        <p>
          GA4 events can repeat. A click, a contact and a booking event are separate signals. Only matched
          booking-system totals can establish attendance and collections. Never add organic sessions to
          all-channel totals.
        </p>
        {unit === "clinic" && (
          <button onClick={() => ctx.goTab("business")}>Reconcile booking systems</button>
        )}
      </section>
      <div className="flow-grid">
        {order
          .filter((f) => forUnit(unit).includes(f))
          .map((feed) => {
            const values = fieldMap[feed].map((k) => ({ k, v: get(feed, k) }));
            const last = all
              .filter((r) => r.feed === feed && r.period !== "goal" && r.day.startsWith(month))
              .sort((a, b) => b.through.localeCompare(a.through))[0];
            return (
              <section key={feed}>
                <div className="flow-line">
                  <h2>{sources[feed]}</h2>
                  <button onClick={() => edit(feed)}>Record totals</button>
                </div>
                <small>
                  {last ? "Latest · " + last.through + " · " + last.origin : "Awaiting a reading"}
                </small>
                {values.map(({ k, v }) => (
                  <Line
                    key={k}
                    name={label(k)}
                    hint={v ? v.origin + " · " + v.through : undefined}
                    value={show(v?.value, k)}
                  />
                ))}
                {last && !values.some((x) => x.v) && (
                  <p className="warn">Partial daily coverage. See Trends for individual readings.</p>
                )}
              </section>
            );
          })}
      </div>
    </>
  );
}
function Trends({ ctx, rows, unit, data, month }: Focus) {
  const [feed, pick] = useState<Feed>(
    () =>
      forUnit(unit).find((f) =>
        rows.some((r) => r.business === unit && r.feed === f && r.period !== "goal"),
      ) ?? forUnit(unit)[0],
  );
  const [field, change] = useState<string>(fieldMap[feed][0]),
    [interval, select] = useState<Interval>("Week"),
    [delta, set] = useState(0);
  const readings = rows.filter(
    (x) => x.business === unit && x.feed === feed && x.period !== "goal" && x.metrics[field] != null,
  );
  const end = endMonth(month + "-01");
  const until = end < data.today ? end : shift(data.today, -1);
  const series = trends(readings, field, interval, until);
  const max = Math.max(1, ...series.map((x) => x.value ?? 0));
  const latest = series.filter((r) => r.value != null).at(-1);
  const plans = ctx.store.data?.plans
    ?.filter((x) => unitFor(x.payload.business) === unit)
    .map((x) => x.payload);
  return (
    <>
      <section>
        <small>HISTORY / {units[unit]}</small>
        <h2>{label(field)}</h2>
        <div className="filters">
          <label>
            Series
            <select
              value={feed}
              onChange={(e) => {
                const f = e.target.value as Feed;
                pick(f);
                change(fieldMap[f][0]);
              }}
            >
              {forUnit(unit).map((f) => (
                <option key={f} value={f}>
                  {sources[f]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Measure
            <select value={field} onChange={(e) => change(e.target.value)}>
              {fieldMap[feed].map((k) => (
                <option value={k} key={k}>
                  {label(k)}
                </option>
              ))}
            </select>
          </label>
          <nav>
            {cadence.map((x) => (
              <button key={x} aria-pressed={interval === x} onClick={() => select(x)}>
                {x}
              </button>
            ))}
          </nav>
        </div>
        <p>
          Eight calendar periods ending with {until}. Gaps indicate incomplete coverage or a measure that
          cannot be added across periods.
        </p>
        {series.map((r) => (
          <div key={r.day} className="p-chart">
            <span>
              {short(r.day)}
              {r.end !== r.day ? " – " + short(r.end) : ""}
              <small>
                {r.day.slice(0, 4)} · {r.days}/{r.expected} days
              </small>
            </span>
            <div className={r.value == null ? "empty" : ""}>
              <i style={{ width: ((r.value ?? 0) / max) * 100 + "%" }} />
            </div>
            <b>{show(r.value, field)}</b>
          </div>
        ))}
        {!latest && <p role="alert">No complete period for this measure. Try another interval or source.</p>}
      </section>
      <PlanningNotice store={ctx.store} />
      <section>
        <small>FORWARD VIEW / {data.today}</small>
        <h2>30, 60 and 90-day forecast</h2>
        <label>
          Scenario · {delta >= 0 ? "+" : ""}
          {delta} probability points
          <input
            type="range"
            min="-30"
            max="30"
            step="5"
            value={delta}
            onChange={(e) => set(Number(e.target.value))}
          />
        </label>
        <p>
          Open opportunities for {units[unit]}, weighted by their entered close probabilities. Horizons
          overlap. Expired or incomplete opportunities are excluded.
        </p>
        <div className="p-steps">
          {[30, 60, 90].map((n) => {
            const f = forecast(plans ?? [], data.today, n, delta);
            return (
              <div key={n}>
                <small>
                  {n} DAYS / through {f.end}
                </small>
                <b>{f.included ? cash(f.weighted / 100) : "—"}</b>
                <span>Scenario · {f.included ? cash(f.scenario / 100) : "—"}</span>
                <small>
                  {plans
                    ? f.included + " included · " + f.missing + " incomplete · " + f.past + " expired"
                    : "Unavailable"}
                </small>
              </div>
            );
          })}
        </div>
        <button onClick={() => ctx.goTab("pipeline")}>Review assumptions</button>
      </section>
    </>
  );
}
function Capacity() {
  const [usage, read] = useState<{ chat: number; claude: number; at: string }>();
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem("bright.usage.v1") || "null");
      if (
        Array.isArray(v) &&
        v.length === 3 &&
        typeof v[2] === "string" &&
        v.slice(0, 2).every((x) => typeof x === "string" && x.trim() && Number(x) >= 0 && Number(x) <= 100)
      )
        read({ chat: Number(v[0]), claude: Number(v[1]), at: v[2] });
    } catch {
      /* Estimates are optional and stay in this browser. */
    }
  }, []);
  if (!usage)
    return <p>To compare weekly capacity, enter your estimates in Handoffs &amp; Costs on this browser.</p>;
  const nearChat = usage.chat >= 90,
    nearClaude = usage.claude >= 90;
  return (
    <div className="prior">
      <small>LAST MANUAL ESTIMATE / {usage.at}</small>
      <p>
        ChatGPT {usage.chat}% · Claude {usage.claude}%
      </p>
      {nearChat && nearClaude
        ? "If both estimates are still current, reserve AI time for coding and urgent reviews. Give Alyssa routine checks and batch low-priority research."
        : nearChat
          ? "If still current, reserve Codex for builds and give Cowork the next research draft."
          : nearClaude
            ? "If still current, batch Cowork reviews and keep source verification with Codex."
            : "Keep the current split and review the slowest jobs first."}
    </div>
  );
}
function Team({ ctx, data, reload }: Props) {
  const summary = efficiency(data.runs, data.reviews);
  const reviewed = summary.reduce((a, b) => a + b.reviewed, 0);
  const tasks = ctx.hud.tasks.filter((t) => !isReport(t) && !["shipped", "verified"].includes(t.status));
  return (
    <>
      <div className="s-metrics">
        <Stat title="REVIEWS" value={reviewed} sub={data.runs.length + " receipts · last 30 days"} />
        <Stat
          title="NET MINUTES SAVED"
          value={reviewed ? summary.reduce((a, b) => a + b.saved, 0) : null}
          sub="Operator estimates"
        />
        <Stat
          title="API COST"
          value={data.usage.usd == null ? null : cash(data.usage.usd)}
          sub={data.usage.runs + " metered sessions"}
        />
        <Stat title="TOKENS" value={show(data.usage.tokens, "tokens")} sub="Metered sessions only" />
      </div>
      <section>
        <div className="flow-line">
          <h2>Workload</h2>
          <button onClick={() => ctx.goTab("analytics")}>Review assignments</button>
        </div>
        <div className="p-steps">
          {roster.map((person) => {
            const assigned = tasks.filter(
              (t) =>
                role(ctx.hud.agents.find((a) => a.id === t.agent_id)?.name ?? t.frontmatter?.relay_to) ===
                person,
            );
            return (
              <div key={person}>
                <small>{person}</small>
                <b>{ctx.hud.loaded && !ctx.hud.coreError ? assigned.length : "—"}</b>
                <span>Open assignments</span>
                <small>
                  {ctx.hud.loaded && !ctx.hud.coreError
                    ? assigned.filter((x) => x.due_at && Date.parse(x.due_at) < Date.now()).length +
                      " past due"
                    : "Awaiting data"}
                </small>
              </div>
            );
          })}
        </div>
        <p>
          Use Codex for engineering and checks, Cowork for research and drafts, Alyssa for coordination and
          Dr. Bright for decisions. Subscription budget is $300/month. Metered sessions do not measure ChatGPT
          or Claude plan limits.
        </p>
        <Capacity />
      </section>
      <section>
        <small>LAST 30 DAYS / MANUAL REVIEW</small>
        <h2>Which automations earned their time?</h2>
        <div className="p-scroll">
          <table>
            <thead>
              <tr>
                <th>Task</th>
                <th>Runs</th>
                <th>Quiet</th>
                <th>Failed / partial</th>
                <th>Useful / rated</th>
                <th>Minutes saved</th>
                <th>Opportunities</th>
                <th>Next review</th>
              </tr>
            </thead>
            <tbody>
              {summary.map((x) => (
                <tr key={x.slug}>
                  <td>{x.slug}</td>
                  <td>{x.total}</td>
                  <td>{x.quiet}</td>
                  <td>{x.failed}</td>
                  <td>
                    {x.useful} / {x.reviewed}
                  </td>
                  <td>{x.reviewed ? x.saved : "—"}</td>
                  <td>{x.reviewed ? x.opportunities : "—"}</td>
                  <td>{x.recommendation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Time saved equals estimated manual time less review and rework. Frequency suggestions require three
          reviews. Schedules stay unchanged.
        </p>
      </section>
      <Feedback data={data} reload={reload} />
    </>
  );
}
