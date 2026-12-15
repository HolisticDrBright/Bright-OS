"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import {
  action,
  channels,
  fieldMap,
  forUnit,
  identity,
  isCash,
  label,
  sources,
  units,
  division,
  endMonth,
  type Action,
  type Summary,
  type Unit,
  type Feed,
  type Slice,
} from "@/lib/performance/model";
import type { linked } from "@/lib/performance/insights";
type SaveProps = { reload: () => void };
type Props = SaveProps & { data: Summary };

function Editor({
  reload,
  build,
  children,
  button,
}: { build: (f: FormData) => unknown; children: ReactNode; button: string } & SaveProps) {
  const [busy, setBusy] = useState(false),
    [notice, say] = useState(""),
    [saved, done] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || saved) return;
    const input = action.safeParse(build(new FormData(e.currentTarget)));
    if (!input.success)
      return say(
        "Check dates, totals and source. Enter at least one value. Count fields require whole numbers.",
      );
    setBusy(true);
    try {
      const r = await fetch("/api/performance", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input.data),
        signal: AbortSignal.timeout(20000),
      });
      const result = await r.json();
      if (!r.ok) {
        say(result.error ?? "Check access. Refresh before retrying.");
        return;
      }
      say(result.changed ? "Saved and checked." : "Already recorded.");
      done(true);
      reload();
    } catch {
      say("Save unconfirmed. Refresh and check the record before retrying.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy || saved}>
        {children}
        <div>
          <button className="primary" type="submit">
            {busy ? "Checking…" : button}
          </button>
        </div>
      </fieldset>
      {notice && <p role={saved ? "status" : "alert"}>{notice}</p>}
      {saved && <small>Reopen this entry to edit the latest saved revision.</small>}
    </form>
  );
}
export function Measurements({
  data,
  reload,
  unit,
  month,
  initial,
  goal,
}: { unit: Unit; month: string; initial: Feed; goal: boolean } & Props) {
  const [feed, pick] = useState<Feed>(forUnit(unit).includes(initial) ? initial : forUnit(unit)[0]);
  const [period, choose] = useState<Slice["period"]>(goal ? "goal" : "month");
  const first = month + "-01",
    last = endMonth(first),
    limit = last < data.today ? last : data.today;
  const [day, onDay] = useState(limit < first ? first : limit);
  const input = { business: unit, feed, period, day: period === "day" ? day : first };
  const prior = data.rows.find((x) => identity(x) === identity(input));
  const [reset, bump] = useState(0);
  return (
    <section>
      <small>AGGREGATES ONLY / {units[unit]}</small>
      <h2>Record a reading or goal</h2>
      <div className="filters">
        <label>
          Source
          <select value={feed} onChange={(e) => pick(e.target.value as Feed)}>
            {forUnit(unit).map((x) => (
              <option key={x} value={x}>
                {sources[x]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Period
          <select value={period} onChange={(e) => choose(e.target.value as Slice["period"])}>
            <option value="month">Month to date</option>
            <option value="day">Single day</option>
            <option value="goal">Monthly goal</option>
          </select>
        </label>
        {period === "day" && (
          <label>
            Day
            <input type="date" value={day} min={first} max={limit} onChange={(e) => onDay(e.target.value)} />
          </label>
        )}
      </div>
      <p>
        Use totals only. Leave unknown values blank and enter zero only when confirmed. A new revision
        replaces the full reading shown for this period. No individual information.
      </p>
      <Values
        key={identity(input) + reset}
        {...{ input, prior, reload, limit, last, reset: () => bump((n) => n + 1) }}
      />
      <details>
        <summary>Import from the Work vault</summary>
        <p>
          The five-minute check reads Work/BrightOS/Aggregates/Performance.json. Sellbird exports can also use
          Work/BrightOS/Outreach/Data/BrightOS.json with Sellbird totals only. Use the approved format below.
          Replace nulls with verified numbers or remove those fields. Up to 100 unique readings per file.
          Corrections must match the current revision. Only validated aggregate values are stored in Bright
          OS.
        </p>
        <pre>
          {JSON.stringify(
            {
              version: 1,
              rows: [
                {
                  ...input,
                  through: period === "goal" ? last : period === "day" ? day : limit,
                  revision: prior?.revision ?? 0,
                  metrics: Object.fromEntries(fieldMap[feed].map((k) => [k, null])),
                },
              ],
            },
            null,
            2,
          )}
        </pre>
      </details>
    </section>
  );
}
function Values({
  input,
  prior,
  reload,
  limit,
  last,
  reset,
}: {
  input: Pick<Slice, "business" | "day" | "feed" | "period">;
  prior?: Summary["rows"][number];
  limit: string;
  last: string;
  reset: () => void;
} & SaveProps) {
  const [base] = useState(prior);
  const feed = input.feed;
  const build = (f: FormData): Action => ({
    kind: "measure",
    value: {
      ...input,
      revision: base?.revision ?? 0,
      through: input.period === "day" ? input.day : input.period === "goal" ? last : String(f.get("through")),
      metrics: Object.fromEntries(
        fieldMap[feed].filter((k) => f.get(k) !== "").map((k) => [k, Number(f.get(k))]),
      ),
    },
  });
  return (
    <>
      <small>
        {base
          ? base.origin + " · revision " + base.revision + " · through " + base.through
          : "First reading for this period"}
      </small>
      {base?.revision !== prior?.revision && (
        <p role="alert">
          A newer revision is available. <button onClick={reset}>Load saved values</button>
        </p>
      )}
      <Editor reload={reload} build={build} button={input.period === "goal" ? "Save goals" : "Save reading"}>
        {input.period === "month" && (
          <label>
            Through (Pacific)
            <input
              type="date"
              min={base?.through ?? input.day}
              max={limit}
              required
              name="through"
              defaultValue={base?.through ?? limit}
            />
          </label>
        )}
        <div className="fields">
          {fieldMap[feed].map((k) => (
            <label key={k}>
              {label(k)}
              <input
                name={k}
                type="number"
                inputMode={isCash(k) ? "decimal" : "numeric"}
                min="0"
                max="10000000000"
                step={isCash(k) ? "0.01" : "1"}
                defaultValue={base?.metrics[k]}
              />
            </label>
          ))}
        </div>
      </Editor>
    </>
  );
}
export function LinkSource({ data, reload, item }: { item: ReturnType<typeof linked>[number] } & Props) {
  const [base] = useState(item);
  const { entry, link, unit } = base;
  const [origin, change] = useState<string>(link?.origin ?? "");
  if (!unit || item.invalid)
    return <p role="alert">Recheck the source and division in Pipeline before relying on attribution.</p>;
  const available = data.threads.filter(
    (t) =>
      t.division === division(unit) &&
      t.category === "Possible interest" &&
      t.stage !== "closed" &&
      !data.touches.some((x) => x.thread_key === t.thread_key),
  );
  const build = (f: FormData) => ({
    kind: "touch",
    value: {
      plan_id: entry.id,
      plan_revision: entry.revision,
      revision: link?.revision ?? 0,
      origin,
      via: f.getAll("via"),
      thread_key: link ? link.thread_key : f.get("thread") || null,
    },
  });
  return (
    <Editor build={build} reload={reload} button="Save source">
      <label>
        First source
        <select required value={origin} onChange={(e) => change(e.target.value)}>
          <option value="">Choose a verified origin</option>
          {channels.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <p>Assisted by</p>
      <div className="p-checks">
        {channels
          .filter((c) => c !== origin)
          .map((c) => (
            <label key={c}>
              <input type="checkbox" name="via" defaultChecked={link?.via.includes(c)} value={c} />
              {c}
            </label>
          ))}
      </div>
      {!link ? (
        <>
          <label>
            Optional Instantly match
            <select name="thread">
              <option value="">No link</option>
              {available.map((t) => (
                <option value={t.thread_key} key={t.thread_key}>
                  {new Date(t.received_at).toLocaleString("en-US", { timeZone: "America/Los_Angeles" })} PT ·{" "}
                  {t.stage} · {t.thread_key.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
          <small>
            Include Instantly as origin or assist for a matched thread. The match is locked on first save.
            Leave blank if unsure.
          </small>
        </>
      ) : (
        <p>{link.thread_key ? "Linked thread · " + link.thread_key.slice(0, 8) : "No thread linked"}</p>
      )}
      <label className="p-check">
        <input type="checkbox" required />I checked the source and any match in the original records.
      </label>
    </Editor>
  );
}
export function Feedback({ data, reload }: Props) {
  const options = data.runs.filter((r) => r.outcome !== "in_progress");
  const [id, select] = useState("");
  const run = options.find((x) => x.slug + "/" + x.ran_at === id);
  const prior = data.reviews.find((x) => x.ran_at === run?.ran_at && x.slug === run?.slug);
  return (
    <section>
      <h2>Review a run</h2>
      <label>
        Receipt
        <select value={id} onChange={(e) => select(e.target.value)}>
          <option value="">Choose completed work</option>
          {options.map((r) => (
            <option value={r.slug + "/" + r.ran_at} key={r.slug + "/" + r.ran_at}>
              {r.slug} · {new Date(r.ran_at).toLocaleString("en-US", { timeZone: "America/Los_Angeles" })} PT
              · {r.outcome}
            </option>
          ))}
        </select>
      </label>
      {run && <ReviewEditor key={id} reload={reload} run={run} prior={prior} />}
    </section>
  );
}
function ReviewEditor({
  run,
  prior,
  reload,
}: { run: Summary["runs"][number]; prior?: Summary["reviews"][number] } & SaveProps) {
  const [base] = useState(prior);
  return (
    <Editor
      build={(f) => ({
        kind: "review",
        value: {
          slug: run.slug,
          ran_at: run.ran_at,
          revision: base?.revision ?? 0,
          minutes_before: Number(f.get("before")),
          minutes_after: Number(f.get("after")),
          opportunities: Number(f.get("opps")),
          useful: f.get("useful") === "yes",
        },
      })}
      reload={reload}
      button="Record review"
    >
      <div className="fields">
        {(
          [
            ["Manual minutes", "before", base?.minutes_before],
            ["Review and rework minutes", "after", base?.minutes_after],
            ["Opportunities found", "opps", base?.opportunities],
          ] as const
        ).map(([caption, name, value]) => (
          <label key={name}>
            {caption}
            <input
              type="number"
              min="0"
              max={name === "opps" ? 1000 : 1440}
              required
              name={name}
              defaultValue={value}
            />
          </label>
        ))}
        <label>
          Useful result
          <select required name="useful" defaultValue={base ? (base.useful ? "yes" : "no") : ""}>
            <option value="">Choose</option>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
        </label>
      </div>
    </Editor>
  );
}
