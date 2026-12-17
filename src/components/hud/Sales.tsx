"use client";
import { useEffect, useState, type ReactNode } from "react";
import type { ViewCtx } from "./BrightOS";
import { usePrivate } from "./Workflow";
import { monitorIssue } from "./health";
import {
  feeds,
  groups,
  labels,
  rate,
  relayState,
  sources,
  state,
  total,
  type SalesDashboard,
  type SalesData,
  type Source,
} from "@/lib/sales/model";
import { todayPT } from "@/lib/business-metrics";
import { active } from "@/lib/planning";
import { taskNote } from "@/lib/knowledge";
import "./sales.css";

const pages = [
  "Overview",
  "Prospecting",
  "Outreach",
  "Pipeline",
  "Deliverability",
  "Intelligence",
  "System health",
] as const;
type Page = (typeof pages)[number];
const time = (s?: string | null) =>
  s
    ? new Date(s).toLocaleString("en-US", {
        timeZone: "America/Los_Angeles",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }) + " PT"
    : "—";
const usd = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n / 100);
const stages = ["Draft", "Active", "Paused", "Complete"];
const divisions = ["Bright Digital", "Corporate Wellness", "Executive Wellness"];
function Metric({
  label,
  value,
  hint,
  open,
}: {
  label: string;
  value: ReactNode;
  hint: string;
  open: () => void;
}) {
  return (
    <button className="s-metric" onClick={open}>
      <small>{label}</small>
      <b>{value ?? "—"}</b>
      <span>{hint}</span>
    </button>
  );
}
function Line({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="s-line">
      <span>{name}</span>
      <b>{children ?? "—"}</b>
    </div>
  );
}
function SourceStamp({ k, d, now }: { k: Source; d: SalesDashboard; now: number }) {
  const f = d.feeds[k],
    status = state(f, k, now);
  return (
    <p className="s-stamp">
      <span className={status === "Checked" ? "s-ok" : "warn"}>{status}</span> ·{" "}
      {f.value ? "Source " + time(f.asOf) : "No verified values"}
    </p>
  );
}
function CampaignTable({ rows }: { rows: SalesData["campaigns"]["rows"] }) {
  return (
    <div className="s-table" tabIndex={0} role="region" aria-label="Campaign statistics">
      <table>
        <thead>
          <tr>
            {[
              "Campaign",
              "Status",
              "Contacted",
              "Sent",
              "Replies",
              "Auto",
              "Bounces",
              "Opt-outs",
              "Interest",
              "Booked",
              "Won",
            ].map((x) => (
              <th key={x}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row">
                {labels[r.key]}
                <small>{groups[r.key]}</small>
              </th>
              <td>
                {r.key === "hold" ? "Hold · " + (stages[r.status] ?? "Check") : (stages[r.status] ?? "Check")}
              </td>
              {[
                r.contacted,
                r.sent,
                r.replies,
                r.automatic,
                r.bounces,
                r.unsubscribed,
                r.interested,
                r.booked,
                r.won,
              ].map((v, i) => (
                <td key={i} className={(i === 4 || i === 5) && v ? "warn" : ""}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function SourceList({ d, now }: { d: SalesDashboard; now: number }) {
  return (
    <section>
      <small>SYNC LOG / PACIFIC TIME</small>
      <h2>Source checks</h2>
      {sources.map((k) => {
        const f = d.feeds[k],
          s = state(f, k, now);
        return (
          <div key={k} className="s-health">
            <div>
              <strong>{feeds[k]}</strong>
              <small className={s === "Checked" ? "s-ok" : "warn"}>{s}</small>
            </div>
            <div>
              <small>Last attempt</small>
              {time(f.attempted)}
            </div>
            <div>
              <small>Last success</small>
              {time(f.success)}
            </div>
            <div>
              <small>Source as of</small>
              {time(f.asOf)}
            </div>
          </div>
        );
      })}
      <p>
        Checks run every 30 minutes while the sales process is open. A failed read keeps the prior values.
        File dates can be older than the last successful import.
      </p>
    </section>
  );
}
export default function Sales(ctx: ViewCtx) {
  const { data: d, failed, reload } = usePrivate<SalesDashboard>("/api/sales");
  const [page, go] = useState<Page>("Overview"),
    [division, filter] = useState("");
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const refresh = () => {
      tick(Date.now());
      if (!document.hidden) reload();
    };
    const timer = setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [reload]);
  function switchTo(p: Page) {
    go(p);
    document.querySelector(".sales")?.scrollTo(0, 0);
  }
  const header = (
    <header>
      <div>
        <small>GROWTH / SELLBIRD + INSTANTLY</small>
        <h1>Sales</h1>
      </div>
      <nav>
        <button
          onClick={() => {
            tick(Date.now());
            reload();
            ctx.store.reload();
            ctx.hud.refresh();
          }}
        >
          Refresh records
        </button>
        <button className="primary" onClick={() => ctx.goTab("pipeline")}>
          Review inbox & deals
        </button>
      </nav>
    </header>
  );
  if (!d?.feeds)
    return (
      <main className="ex flow sales">
        <div className="ex-wrap">
          {header}
          <p role="status">{failed ? "Sales records unavailable. Try again." : "Loading sales records…"}</p>
        </div>
      </main>
    );
  const f = d.feeds,
    all = f.campaigns.value,
    rows = all?.rows.filter((x) => x.key !== "hold") ?? [];
  const r = f.ranking.value,
    deals = f.deals.value,
    intel = f.intelligence.value,
    experiments = f.results.value;
  const stamp = (k: Source) => <SourceStamp k={k} d={d} now={now} />;
  const issue = monitorIssue(d.monitor, now),
    relay = relayState(d.relay, now);
  const problems = sources.filter((k) => state(f[k], k, now) !== "Checked");
  const gaps = [
    ...problems.map((k) => feeds[k]),
    ...(issue ? [issue] : []),
    ...(relay !== "Recent heartbeat" ? ["Local relay"] : []),
    ...(!d.outcomes ? ["Review totals"] : []),
    ...(!d.schedule || d.schedule.paused || !d.schedule.success_at || d.schedule.outcome === "failed"
      ? ["Daily research"]
      : []),
  ];
  const plans = ctx.store.failed
    ? undefined
    : ctx.store.data?.plans?.map((e) => e.payload).filter((p) => p.kind === "opportunity");
  const reports = ctx.hud.reports
    .map(taskNote)
    .filter((n) => ["outreach", "sales", "discovery", "bds", "growth"].includes(n.kind))
    .sort((a, b) => b.at.localeCompare(a.at));
  const held = all?.rows.find((x) => x.key === "hold");
  const pilots = rows.filter((x) => x.key === "mapA" || x.key === "mapB");
  const sum = (key: "pending" | "positive" | "optouts" | "booked" | "won" | "cents") =>
    d.outcomes?.reduce((n, o) => n + o[key], 0);
  const alerts: string[] = [];
  if (held && (held.status === 1 || held.sent > 0 || held.contacted > 0))
    alerts.push("The non-sending hold shows activity or is active. Check Instantly now.");
  if (all?.extra) alerts.push(all.extra + " untracked campaign entries. Verify the campaign mapping.");
  if (pilots.some((x) => x.bounces))
    alerts.push("A Maps pilot recorded a bounce. Verify the affected cohort.");
  if (f.mail.value?.some((x) => x.active < x.total || x.warming < x.total || x.score === null))
    alerts.push("Verify mailbox status and warmup in Instantly.");
  if (sum("optouts")) alerts.push(sum("optouts") + " stored opt-outs need suppression review.");
  if (deals?.overdue)
    alerts.push(deals.overdue + " Sellbird follow-ups were overdue on " + deals.dueDate + ".");
  const inbox = (
    <section>
      <small>BRIGHT OS / STORED THREADS</small>
      <h2>Inbox review</h2>
      <p className={issue ? "warn" : ""}>
        {issue ?? "Inbox checked"} · {time(d.monitor?.checked_at)}
      </p>
      {d.outcomes?.map((o) => (
        <Line name={o.division} key={o.division}>
          {o.optouts} opt-outs · {o.positive} possible interest · {o.pending} other
        </Line>
      )) ?? <p>Thread counts unavailable.</p>}
      {issue && <p role="alert">Recent replies may be missing. Check Unibox directly.</p>}
      <p>Unreviewed threads only. Confirm intent in Unibox before recording outcomes.</p>
      <nav>
        <button onClick={() => ctx.goTab("pipeline")}>Review threads</button>
        <a href="https://app.instantly.ai/app/unibox" target="_blank" rel="noreferrer">
          Open Unibox
        </a>
      </nav>
    </section>
  );
  return (
    <main className="ex flow sales">
      <div className="ex-wrap">
        {header}
        <nav className="s-nav" aria-label="Sales views">
          {pages.map((p) => (
            <button key={p} aria-pressed={page === p} onClick={() => switchTo(p)}>
              {p}
            </button>
          ))}
        </nav>
        {(failed || d.storageError) && (
          <p role="alert">
            Sales refresh failed. Earlier readings may be stale. Check database access and reload.
          </p>
        )}
        {alerts.map((a) => (
          <p role="alert" key={a}>
            {a}
          </p>
        ))}
        {gaps.length > 0 && page !== "System health" && (
          <button className="s-attention" onClick={() => switchTo("System health")}>
            Check {gaps.length} {gaps.length === 1 ? "source" : "sources"} · {gaps.slice(0, 3).join(", ")}
            {gaps.length > 3 ? " and " + (gaps.length - 3) + " more" : ""}
          </button>
        )}
        {page === "Overview" && (
          <>
            <div className="s-metrics">
              <Metric
                label="REVIEW HOLD"
                value={f.hold.value?.waiting}
                hint={
                  state(f.hold, "hold", now) === "Checked"
                    ? "Apollo · review only"
                    : "Prior count / check source"
                }
                open={() => switchTo("Prospecting")}
              />
              <Metric
                label="SENT"
                value={all && total(rows, "sent")}
                hint={
                  state(f.campaigns, "campaigns", now) === "Checked"
                    ? "All time · excludes hold"
                    : "Check campaign coverage"
                }
                open={() => switchTo("Outreach")}
              />
              <Metric
                label="POSSIBLE INTEREST"
                value={sum("positive")}
                hint={issue ? "Stored only · check Unibox" : "Stored · needs review"}
                open={() => ctx.goTab("pipeline")}
              />
              <Metric
                label="CONFIRMED WINS"
                value={sum("won")}
                hint={
                  sum("cents") != null
                    ? usd(sum("cents")!) + " · manual attribution"
                    : "Attribution unavailable"
                }
                open={() => switchTo("Pipeline")}
              />
            </div>
            <div className="flow-grid">
              <div>
                <section className="ex-hero">
                  <small>OUTREACH / ALL TIME</small>
                  <h2>Campaigns by division</h2>
                  {stamp("campaigns")}
                  {all && (
                    <>
                      <p>
                        {rows.filter((x) => x.status === 1).length} active ·{" "}
                        {rows.filter((x) => x.status === 0).length} draft · 1 separate hold
                      </p>
                      {divisions.map((g) => {
                        const subset = rows.filter((x) => groups[x.key] === g);
                        const sent = total(subset, "sent");
                        return (
                          <div key={g} className="s-bar">
                            <Line name={g}>{sent} sent</Line>
                            <progress
                              max={Math.max(1, total(rows, "sent"))}
                              value={sent}
                              aria-label={g + " share of sends"}
                            />
                            <small>
                              {total(subset, "contacted")} contacted · {total(subset, "replies")} replies ·{" "}
                              {total(subset, "automatic")} automated · {total(subset, "bounces")} bounced
                            </small>
                          </div>
                        );
                      })}
                    </>
                  )}
                  <button onClick={() => switchTo("Outreach")}>Compare campaigns</button>
                </section>
                <section>
                  <small>PROSPECTING</small>
                  <h2>Research queue</h2>
                  <Line name="Ranked prospects">{r?.total}</Line>
                  <Line name="Scored 80 or higher">{r?.high}</Line>
                  <Line name="Website issues flagged">{r?.issues ?? intel?.website}</Line>
                  {stamp("ranking")}
                  <button onClick={() => switchTo("Prospecting")}>Review prospecting</button>
                </section>
              </div>
              <div>
                {inbox}
                <section>
                  <small>SELLBIRD / NEXT STEPS</small>
                  <h2>Follow-ups</h2>
                  <Line name="Overdue">{deals?.overdue}</Line>
                  <Line name="Due today">{deals?.dueDate === todayPT() ? deals.today : null}</Line>
                  <Line name="No follow-up date">{deals?.unscheduled}</Line>
                  {stamp("deals")}
                  <button onClick={() => switchTo("Pipeline")}>Check stages</button>
                </section>
              </div>
            </div>
          </>
        )}
        {page === "Prospecting" && (
          <div className="flow-grid">
            <section>
              <small>RESEARCH / SCORES OUT OF 100</small>
              <h2>Prospect quality</h2>
              {stamp("ranking")}
              <Line name="Ranked rows">{r?.total}</Line>
              <Line name="80–100">{r?.high}</Line>
              <Line name="60–79">{r?.mid}</Line>
              <Line name="Below 60">{r?.low}</Line>
              <h3>Division coverage</h3>
              <Line name="Bright Digital">{r?.digital}</Line>
              <Line name="Corporate Wellness">{r?.corporate}</Line>
              <Line name="Executive Wellness">{r?.executive}</Line>
              <p>Scores help prioritize research. Only explicitly qualified records count as qualified.</p>
            </section>
            <section>
              <small>MANUAL APPROVAL</small>
              <h2>Prospects on hold</h2>
              <Line name="Apollo review list">{f.hold.value?.waiting}</Line>
              {stamp("hold")}
              <Line name="Website issues flagged">{r?.issues ?? intel?.website}</Line>
              <Line name="Marked qualified">{r?.qualified}</Line>
              <p>
                Review the evidence, opener, verification and suppression status before considering
                enrollment. The review list and the campaign holding alternates are separate.
              </p>
              <p>
                Individual findings stay in the local Outreach folder. A dash indicates missing or
                unrecognized data.
              </p>
              <button onClick={() => ctx.goTab("knowledge")}>Search research reports</button>
            </section>
          </div>
        )}
        {page === "Outreach" && (
          <>
            <section>
              <div className="flow-line">
                <div>
                  <small>INSTANTLY / ALL TIME</small>
                  <h2>Campaign performance</h2>
                </div>
                <select
                  aria-label="Filter campaigns"
                  value={division}
                  onChange={(e) => filter(e.target.value)}
                >
                  <option value="">All divisions</option>
                  {divisions.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </div>
              {stamp("campaigns")}
              {all && (
                <CampaignTable rows={all.rows.filter((x) => !division || groups[x.key] === division)} />
              )}
              <p>
                Contacted counts are per campaign. The same prospect can appear in more than one. Replies,
                automatic responses and CRM statuses come from Instantly. Verify human intent separately.
              </p>
            </section>
            <div className="flow-grid">
              <section>
                <small>BRIGHT DIGITAL / MAPS</small>
                <h2>Control vs. researched</h2>
                {pilots.map((p) => {
                  const c = p.key === "mapA" ? experiments?.a : experiments?.b;
                  return (
                    <div key={p.key}>
                      <h3>{labels[p.key]}</h3>
                      <Line name="Sends / bounces">
                        {p.sent} / {p.bounces}
                      </Line>
                      <Line name="Companies contacted">{c?.contacted}</Line>
                      <Line name="Confirmed positive rate">
                        {c ? rate(c.positive, c.contacted) + " · " + c.positive + " positive" : null}
                      </Line>
                      <Line name="Booked / won">{c ? c.booked + " / " + c.won : null}</Line>
                    </div>
                  );
                })}
                {stamp("results")}
                <p>
                  Compare unique companies after both cohorts finish and seven more days pass. No winner is
                  selected automatically.
                </p>
              </section>
              {inbox}
            </div>
          </>
        )}
        {page === "Pipeline" && (
          <>
            <div className="flow-grid">
              <section>
                <small>SELLBIRD / PRIVATE DEAL REGISTER</small>
                <h2>Deal stages</h2>
                {stamp("deals")}
                <Line name="Open">{deals?.open}</Line>
                <Line name="In proposal">{deals?.proposal}</Line>
                <Line name="Booked">{deals?.booked}</Line>
                <Line name="Won">{deals?.won}</Line>
                <Line name="Lost or closed">{deals?.lost}</Line>
                <Line name="Entered won value">
                  {deals && deals.won > deals.unpriced ? usd(deals.cents) : null}
                </Line>
                <Line name="Wins missing an amount">{deals?.unpriced}</Line>
                <h3>Follow-ups · {deals?.dueDate ?? "date unknown"}</h3>
                <Line name="Overdue / due / undated">
                  {deals ? deals.overdue + " / " + deals.today + " / " + deals.unscheduled : null}
                </Line>
              </section>
              <section>
                <small>BRIGHT OS / SHARED RECORDS</small>
                <h2>Opportunity review</h2>
                <Line name="Open deals">{plans?.filter(active).length}</Line>
                <Line name="Due by today">
                  {plans?.filter((p) => active(p) && p.due <= todayPT()).length}
                </Line>
                <Line name="Proposals">{plans?.filter((p) => p.stage === "Proposal").length}</Line>
                {ctx.store.data?.limited && (
                  <p role="alert">Only the latest 500 shared records are covered.</p>
                )}
                <h3>Confirmed inbox outcomes</h3>
                {d.outcomes?.map((o) => (
                  <Line name={o.division} key={o.division}>
                    {o.booked} booked · {o.won} won · {usd(o.cents)}
                  </Line>
                ))}
                <p>
                  Keep these sources separate. A deal can appear in several places. Use Business for
                  collections.
                </p>
                <nav>
                  <button onClick={() => ctx.goTab("pipeline")}>Manage pipeline</button>
                  <button onClick={() => ctx.goTab("business")}>View collections</button>
                </nav>
              </section>
            </div>
          </>
        )}
        {page === "Deliverability" && (
          <div className="flow-grid">
            <section>
              <small>INSTANTLY / ACCOUNT STATUS</small>
              <h2>Sending domains</h2>
              {stamp("mail")}
              {f.mail.value?.map((x) => (
                <div key={x.key}>
                  <h3>{x.key}</h3>
                  <Line name="Active / total">
                    {x.active} / {x.total}
                  </Line>
                  <Line name="Warmup enabled">{x.warming}</Line>
                  <Line name="Lowest warmup score">{x.score}</Line>
                </div>
              ))}
              <p>
                Warmup scores do not establish inbox placement or DNS alignment. Verify authentication
                separately.
              </p>
            </section>
            <section>
              <small>ALL TIME / EXCLUDES HOLD</small>
              <h2>Bounces & opt-outs</h2>
              {stamp("campaigns")}
              {all &&
                divisions.map((g) => {
                  const a = rows.filter((x) => groups[x.key] === g);
                  return (
                    <div key={g}>
                      <h3>{g}</h3>
                      <Line name="Bounces / sends">
                        {total(a, "bounces")} / {total(a, "sent")}
                      </Line>
                      <Line name="Bounce rate">{rate(total(a, "bounces"), total(a, "sent"))}</Line>
                      <Line name="Unsubscribed">{total(a, "unsubscribed")}</Line>
                    </div>
                  );
                })}
              <Line name="Local delivery flags">{intel?.healthFlags}</Line>
              <p>Check Delivery.md for the latest local domain review. A dash indicates an unknown result.</p>
            </section>
          </div>
        )}
        {page === "Intelligence" && (
          <div className="flow-grid">
            <section>
              <small>SELLBIRD / RESEARCH</small>
              <h2>Market signals & offers</h2>
              {stamp("intelligence")}
              <Line name="Brands tracked">{intel?.brands}</Line>
              <Line name="Competitors tracked">{intel?.competitors}</Line>
              <Line name="Reported signals">{intel?.signals}</Line>
              <Line name="Businesses with drafts">{intel?.businesses}</Line>
              <Line name="Offer drafts">{intel?.offers}</Line>
              <Line name="Objection drafts">{intel?.objections}</Line>
              <Line name="Maps companies with objections">{experiments?.objections}</Line>
              <h3>Offer outcomes</h3>
              {stamp("deals")}
              {deals?.offers.length ? (
                deals.offers.map((o) => (
                  <Line key={o.code} name={o.code}>
                    {o.won} wins · {o.total} tagged deals
                  </Line>
                ))
              ) : (
                <p>No verified deal totals by offer code.</p>
              )}
              <h3>Objection patterns</h3>
              {deals?.reasons.length ? (
                deals.reasons.map((o) => (
                  <Line key={o.name} name={o.name}>
                    {o.count}
                  </Line>
                ))
              ) : (
                <p>No verified objection categories.</p>
              )}
              <p>
                Only explicit counts are shown. Drafts and signals require review. Winning offers need
                measured outcomes.
              </p>
              <button onClick={() => ctx.goTab("advisory")}>Review experiments</button>
            </section>
            <section>
              <small>BRIGHT OS / RECENT REPORTS</small>
              <h2>Research notes</h2>
              {ctx.hud.coreError ? (
                <p>Report coverage unavailable.</p>
              ) : !reports.length ? (
                <p>No matching reports loaded.</p>
              ) : (
                reports.slice(0, 6).map((n) => (
                  <details key={n.path}>
                    <summary>
                      {n.title}
                      <small>{time(n.at)}</small>
                    </summary>
                    <div className="ex-body">{n.body}</div>
                    <small>{n.path}</small>
                  </details>
                ))
              )}
              <button onClick={() => ctx.goTab("knowledge")}>Search the archive</button>
            </section>
          </div>
        )}
        {page === "System health" && (
          <>
            <SourceList d={d} now={now} />
            <div className="flow-grid">
              <section>
                <small>LOCAL SERVICES</small>
                <h2>Connection checks</h2>
                <Line name="Sellbird relay">{relay}</Line>
                <Line name="Last heartbeat">{time(d.relay.at)}</Line>
                <p>Heartbeat expires after five minutes. A catch-up run alone cannot prove uptime.</p>
                <Line name="Inbox monitor">{issue ?? "Checked"}</Line>
                <Line name="Last check">{time(d.monitor?.checked_at)}</Line>
                <Line name="Daily sales refresh">
                  {d.schedule?.paused ? "Paused" : (d.schedule?.outcome ?? "Run unverified")}
                </Line>
                <Line name="Last successful receipt">{time(d.schedule?.success_at)}</Line>
                <Line name="Next scheduled">{time(d.schedule?.next_at)}</Line>
                <button onClick={() => ctx.goTab("control")}>Check automations</button>
              </section>
              <section>
                <small>WORK / BRIGHTOS / OUTREACH</small>
                <h2>Local files</h2>
                {d.files.map((x) => (
                  <Line key={x.name} name={x.name}>
                    {time(x.at)}
                  </Line>
                ))}
                <p>
                  Either ranking location is supported. A modified file alone cannot confirm a successful run.
                </p>
              </section>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
