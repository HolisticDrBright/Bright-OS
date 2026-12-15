"use client";
import { useState, useRef, useMemo } from "react";
import {
  active,
  boardChecks,
  businessLabel,
  dollars,
  forecast,
  hit,
  type Entry,
  type Plan,
  type PlanningData,
} from "@/lib/planning";
import { planNotes, taskNote, type Archive } from "@/lib/knowledge";
import { todayPT } from "@/lib/business-metrics";
import { roster } from "@/lib/relay";
import { PlanningNotice, usePrivate } from "./Workflow";
import type { ViewCtx } from "./BrightOS";
import { PlanEditor, type Edit } from "./PlanEditor";
import Outreach from "./Outreach";

function Forecast({ plans }: { plans: Plan[] }) {
  const [days, horizon] = useState(30),
    [shift, adjust] = useState(0);
  const f = forecast(plans, todayPT(), days, shift);
  return (
    <section className="ex-hero">
      <small>FORECAST / OPEN OPPORTUNITIES ONLY</small>
      <div className="flow-line">
        <h2>{f.included ? dollars(f.weighted) : "—"} weighted value</h2>
        <select aria-label="Forecast horizon" value={days} onChange={(e) => horizon(Number(e.target.value))}>
          {[30, 60, 90].map((n) => (
            <option key={n} value={n}>
              {n} days
            </option>
          ))}
        </select>
      </div>
      <p>
        {f.included} eligible through {f.end} PT · {f.included ? dollars(f.gross) : "—"} face value
      </p>
      <label>
        Change each probability by {shift > 0 ? "+" : ""}
        {shift} percentage points
        <input
          type="range"
          min="-30"
          max="30"
          step="5"
          value={shift}
          onChange={(e) => adjust(Number(e.target.value))}
        />
      </label>
      <p>
        Scenario · <strong>{f.included ? dollars(f.scenario) : "—"}</strong> ·{" "}
        {f.included ? dollars(f.scenario - f.weighted) + " change" : "Add complete opportunities to compare."}
      </p>
      <p>
        Open value × entered probability, capped at 0–100%. Each deal counts once. This estimates future wins.
        Collections are tracked in Business.
      </p>
      <small>
        EXCLUDED · {f.missing} incomplete · {f.past} past close · {f.later} later
      </small>
    </section>
  );
}
function Review({ plans, goTab }: { plans: Plan[]; goTab: ViewCtx["goTab"] }) {
  const { due, expired, missing, results, below } = boardChecks(plans, todayPT());
  return (
    <section>
      <small>LOCAL REVIEW / NO MODEL CALL</small>
      <h2>Decisions this week</h2>
      {below.length > 0 && (
        <p role="alert">
          {below.length} adopted despite missing the target. Check the rationale and evidence.
        </p>
      )}
      {expired.length > 0 && (
        <p className="warn">
          {expired.length} open deals have passed the expected close. Confirm the stage before reforecasting.
        </p>
      )}
      {missing.length > 0 && (
        <p>
          {missing.length} incomplete deals excluded from the forecast. Add the missing value, probability or
          close date when known.
        </p>
      )}
      {due.length === 0 ? (
        <p>No actions due today or earlier in the selected records.</p>
      ) : (
        <>
          <h3>Due now · {due.length}</h3>
          {due.slice(0, 3).map((p) => (
            <div key={p.kind + p.title + p.business} className="ex-line">
              <strong>{p.title}</strong>
              <small>
                {p.due} · {p.owner} · {p.business}
              </small>
              {p.next}
            </div>
          ))}
        </>
      )}
      <button onClick={() => goTab("pipeline")}>Open pipeline</button>
      <h3>What worked?</h3>
      {results.length === 0 ? (
        <p>No measured experiments in this selection.</p>
      ) : (
        <>
          <p>
            {results.filter((p) => hit(p)).length} of {results.length} measured tests reached the stated
            target. This alone cannot establish causality.
          </p>
          {results.slice(0, 5).map((p) => (
            <details key={p.title + p.business}>
              <summary>
                {p.title} · {hit(p) ? "Target met" : "Target missed"}
              </summary>
              <p>
                {p.measure} · {p.baseline} baseline · {p.actual} observed · {p.target} target
              </p>
              <p>{p.evidence}</p>
            </details>
          ))}
        </>
      )}
    </section>
  );
}
function Board({ data, goTab }: { data?: PlanningData; goTab: ViewCtx["goTab"] }) {
  const [question, ask] = useState(""),
    [msg, say] = useState("");
  const records = data?.meetings ?? [];
  const meetings = records.filter((m) => m.source === "advisory-board");
  return (
    <section>
      <small>ADVISORY BOARD / DECISIONS</small>
      <h2>Prepare a question</h2>
      <label>
        Decision to make
        <textarea
          value={question}
          maxLength={1000}
          rows={3}
          placeholder="Which offer should we test first, and what evidence would change that decision?"
          onChange={(e) => ask(e.target.value)}
        />
      </label>
      <p>
        Copy for review. Running a new /board question in Command uses a metered model. No request runs here.
      </p>
      <nav>
        <button
          disabled={!question.trim()}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText("/board " + question.trim());
              say("Copied for review.");
            } catch {
              say("Copy your question manually with the /board prefix.");
            }
          }}
        >
          Copy question
        </button>
        <button onClick={() => goTab("command")}>Command</button>
      </nav>
      <p role="status">{msg}</p>
      <h3>Meeting history</h3>
      {data?.meetings === null ? (
        <p role="alert">Meeting history unavailable.</p>
      ) : (
        !meetings.length && <p>No meetings in the loaded records.</p>
      )}
      {data?.meetingLimit && <p>Latest 100 entries only. Older meetings or updates may be missing.</p>}
      {meetings.map((m) => (
        <details key={m.id}>
          <summary>
            {todayPT(new Date(m.created_at))} · {m.content.split("\n")[0]}
          </summary>
          <div className="ex-body">{m.content}</div>
          {records
            .filter((r) => r.source === "advisory-board:" + m.id)
            .map((r) => (
              <p key={r.id}>
                {todayPT(new Date(r.created_at))} · Reported update · {r.content}
              </p>
            ))}
          <small>Record an update in Command with /board outcome {m.id} followed by the outcome.</small>
        </details>
      ))}
    </section>
  );
}
function History({ id }: { id: string }) {
  const { data, failed } = usePrivate<{ history: Entry[] }>("/api/planning?history=" + id);
  if (!data) return <p>{failed ? "History unavailable." : "Loading history…"}</p>;
  return (
    <div>
      <small>LAST 50 REVISIONS</small>
      {data.history.map((r) => (
        <details key={r.revision}>
          <summary>
            v{r.revision} · {todayPT(new Date(r.recorded_at))} · {r.payload.stage}
          </summary>
          {Object.entries(r.payload).map(([k, v]) => (
            <p key={k}>
              {k} · {k === "cents" && typeof v === "number" ? dollars(v) : (v ?? "—")}
            </p>
          ))}
        </details>
      ))}
    </div>
  );
}
function PlanRow({ entry, ctx, edit }: { entry: Entry; ctx: ViewCtx; edit: (v: Edit) => void }) {
  const [show, toggle] = useState(false);
  const p = entry.payload,
    source = [...ctx.hud.tasks, ...ctx.hud.reports].find((t) => t.id === p.sourceId);
  const closed = !active(p),
    late = !closed && p.due < todayPT();
  const brand = ctx.hud.brands.find((b) => businessLabel(b.name).toLowerCase() === p.business.toLowerCase());
  return (
    <details>
      <summary>
        <b>{p.title}</b> · {p.stage}
        {p.kind === "opportunity" && p.cents !== null ? " · " + dollars(p.cents) : ""}
        <small>
          {p.business} · {p.owner} ·{" "}
          <span className={late ? "warn" : ""}>
            {closed ? "Last due" : late ? "Overdue" : "Due"} {p.due}
          </span>
        </small>
      </summary>
      <p>Next step · {p.next}</p>
      {p.kind === "opportunity" ? (
        <p>
          {p.channel} · Close {p.expected ?? "unknown"} · Probability{" "}
          {p.chance == null ? "unknown" : p.chance + "%"}
        </p>
      ) : (
        <>
          <p>{p.hypothesis}</p>
          <p>
            {p.measure} · Baseline {p.baseline} · Target {p.target} · Observed {p.actual ?? "—"}
          </p>
          <p>Stop rule · {p.stop}</p>
          <p>
            {hit(p) === null ? "No result" : hit(p) ? "Target met" : "Target missed"} ·{" "}
            {p.evidence ?? "Evidence pending"}
          </p>
        </>
      )}
      {p.sourceId && <p>Source · {source?.obsidian_path || source?.title || p.sourceId}</p>}
      <small>
        REVISION {entry.revision} · {todayPT(new Date(entry.recorded_at))}
      </small>
      <nav>
        <button onClick={() => edit({ kind: p.kind, entry })}>Edit record</button>
        <button
          onClick={() =>
            ctx.delegate({
              to: p.owner,
              title: ("Follow up · " + p.title).slice(0, 120),
              body: p.business + " · " + p.next + "\nBright OS record " + entry.id,
              criteria:
                p.kind === "experiment"
                  ? "Report " + p.measure + " for the test window with dated evidence and a stop rule check."
                  : "Return the confirmed stage and next date. Use aggregate details only.",
              brand: source?.brand_id ?? brand?.id,
              parent: source?.frontmatter?.relay_to ? source.id : undefined,
            })
          }
        >
          Draft handoff
        </button>
        <button onClick={() => toggle(!show)}>{show ? "Hide history" : "History"}</button>
      </nav>
      {show && <History id={entry.id} />}
    </details>
  );
}
export function Planning(ctx: ViewCtx & { page: "pipeline" | "advisory" }) {
  const { store, hud, page } = ctx;
  const sales = page === "pipeline",
    kind = sales ? "opportunity" : "experiment";
  const [draft, edit] = useState<Edit>(),
    [notice, say] = useState(""),
    [business, filter] = useState(""),
    [owner, person] = useState(""),
    [mode, choose] = useState("Open");
  const scroll = useRef<HTMLElement>(null);
  const archive = usePrivate<Archive>("/api/knowledge");
  const all = store.data?.plans ?? [];
  const notes = useMemo(
    () => [
      ...hud.tasks.map(taskNote),
      ...hud.reports.map(taskNote),
      ...planNotes(store.data),
      ...(archive.data?.notes ?? []),
    ],
    [hud.tasks, hud.reports, store.data, archive.data],
  );
  const signals = notes
    .filter(
      (n) =>
        n.task &&
        (["bds", "sales", "outreach", "growth", "conversion", "discovery"].includes(n.kind) ||
          n.task.frontmatter?.opportunity === true ||
          n.task.frontmatter?.category === "opportunity") &&
        !["verified", "shipped"].includes(n.task.status),
    )
    .sort((a, b) => b.at.localeCompare(a.at));
  const list = all.filter(
    (e) => (!business || e.payload.business === business) && (!owner || e.payload.owner === owner),
  );
  const visible = list
    .filter((e) => e.payload.kind === kind && (mode === "All" || active(e.payload) === (mode === "Open")))
    .sort((a, b) => a.payload.due.localeCompare(b.payload.due));
  const open = list.filter((e) => e.payload.kind === kind && active(e.payload));
  const won = list.filter((e) => e.payload.kind === "opportunity" && e.payload.stage === "Won");
  const available = !!store.data?.plans && !store.failed;
  const start = (v?: Edit) => {
    edit(v);
    say("");
    scroll.current?.scrollTo(0, 0);
  };
  return (
    <main ref={scroll} className="ex flow">
      <div className="ex-wrap">
        <header>
          <div>
            <small>{sales ? "GROWTH / PIPELINE" : "STRATEGY / ADVISORY BOARD"}</small>
            <h1>{sales ? "Opportunity inbox" : "Forecast and experiments"}</h1>
          </div>
          <nav>
            <button
              onClick={() => {
                store.reload();
                hud.refresh();
                archive.reload();
              }}
            >
              Refresh
            </button>
            <button className="primary" disabled={!available || !!draft} onClick={() => start({ kind })}>
              New {kind}
            </button>
          </nav>
        </header>
        <PlanningNotice store={store} />
        {hud.coreError && <p role="alert">Report and task coverage unverified.</p>}
        {draft ? (
          <PlanEditor
            brands={hud.brands.map((b) => b.name)}
            notes={notes}
            available={available}
            edit={draft}
            close={() => start()}
            finish={(title) => {
              start();
              filter("");
              person("");
              choose("All");
              say("Saved · " + title);
              store.reload();
            }}
          />
        ) : (
          <>
            <div role="status">{notice}</div>
            <section>
              <div className="filters">
                <label>
                  Business
                  <select value={business} onChange={(e) => filter(e.target.value)}>
                    <option value="">All businesses</option>
                    {Array.from(new Set(all.map((e) => e.payload.business))).map((b) => (
                      <option key={b}>{b}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Owner
                  <select value={owner} onChange={(e) => person(e.target.value)}>
                    <option value="">All owners</option>
                    {roster.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                </label>
                <div className="grow">
                  <small>
                    SHARED RECORDS ·{" "}
                    {sales ? "EXCLUDES INSTANTLY ATTRIBUTION" : "FILTERS APPLY TO FORECAST AND EXPERIMENTS"}
                  </small>
                  <strong>
                    {available
                      ? open.length +
                        " open · " +
                        open.filter((e) => e.payload.due <= todayPT()).length +
                        " due by today"
                      : "Totals unavailable"}
                    {sales && available
                      ? " · " +
                        won.length +
                        " won · " +
                        dollars(
                          won.reduce(
                            (s, e) => s + (e.payload.kind === "opportunity" ? (e.payload.cents ?? 0) : 0),
                            0,
                          ),
                        ) +
                        " won value"
                      : ""}
                  </strong>
                </div>
              </div>
            </section>
            <div className="flow-grid">
              <div>
                {sales ? <Outreach /> : available && <Forecast plans={list.map((e) => e.payload)} />}
                <section>
                  <small>{sales ? "ACTIVE SALES WORK" : "EXPERIMENT LOG"}</small>
                  <h2>{sales ? "Opportunities" : "Experiments"}</h2>
                  <nav>
                    {["Open", "Closed", "All"].map((k) => (
                      <button key={k} aria-pressed={mode === k} onClick={() => choose(k)}>
                        {k}
                      </button>
                    ))}
                  </nav>
                  {visible.map((e) => (
                    <PlanRow key={e.id + "-" + e.revision} entry={e} ctx={ctx} edit={start} />
                  ))}
                  {!visible.length && available && (
                    <p>No matching records. Add one using the button above.</p>
                  )}
                </section>
              </div>
              <div>
                {sales ? (
                  <>
                    <section>
                      <small>RESEARCH / ALL BUSINESSES</small>
                      <h2>Review before qualifying</h2>
                      <p>
                        Signals have no assigned deal value. Check the source and verify interest first. Keep
                        Instantly outcomes in the inbox to avoid counting them twice.
                      </p>
                      {signals.slice(0, 25).map((n) => {
                        const linked = all.find(
                          (e) => e.payload.kind === kind && e.payload.sourceId === n.task?.id,
                        );
                        return (
                          <details key={n.path}>
                            <summary>
                              {n.title}
                              <small>
                                {n.kind} · {todayPT(new Date(n.at))} {linked ? "· Linked" : ""}
                              </small>
                            </summary>
                            <div className="ex-body">{n.body}</div>
                            <p>{n.path}</p>
                            {linked ? (
                              <p>Linked · {linked.payload.title}</p>
                            ) : ["sales","outreach"].includes(n.kind) ? (
                              <p>Open Unibox to verify replies.</p>
                            ) : (
                              <button disabled={!available} onClick={() => start({ kind, source: n })}>
                                Review as opportunity
                              </button>
                            )}
                          </details>
                        );
                      })}
                      <button onClick={() => ctx.goTab("knowledge")}>Search all reports</button>
                    </section>
                    <section>
                      <small>LOCAL SALES RESEARCH</small>
                      <button onClick={() => ctx.goTab("sales")}>Open Sales dashboard</button>
                      <h3>Output times · PT</h3>
                      {archive.data?.sales?.length ? (
                        archive.data.sales.map((s) => (
                          <p key={s.name}>
                            {s.name} ·{" "}
                            {s.at
                              ? new Date(s.at).toLocaleString("en-US", { timeZone: "America/Los_Angeles" }) +
                                (Date.now() - Date.parse(s.at) > 86400000 ? " · older than 24h" : "")
                              : "Missing or empty"}
                          </p>
                        ))
                      ) : (
                        <p>Local folder unavailable or still loading.</p>
                      )}
                      <p>
                        File times only. Contact files stay in the vault. Check all three outputs before
                        relying on this report.
                      </p>
                    </section>
                  </>
                ) : (
                  <>
                    {available && <Review plans={list.map((e) => e.payload)} goTab={ctx.goTab} />}
                    <Board data={store.data} goTab={ctx.goTab} />
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
