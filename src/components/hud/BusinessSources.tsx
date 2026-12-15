"use client";
import { useEffect, useState } from "react";
import {
  aggregateSchema,
  aggregateTemplate,
  feeds,
  feedFields,
  feedLabels,
  reconciliation,
  todayPT,
  type MonthData,
  type Feed,
} from "@/lib/business-metrics";
import type { GrowthSnapshot } from "@/lib/website-growth";
import { fields, sources, rollup } from "./business";
type Data = {
  shared: MonthData | null;
  configured: { ga4: boolean; gsc: boolean };
  waitlist: { total: number; at: string } | null;
  seoAt: string | null;
  partial: boolean;
  scorecard: { snapshot: GrowthSnapshot; ranAt: string } | null;
};
const stamp = (s: string) =>
  new Date(s).toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " PT";
function endOfMonth(month: string) {
  const d = new Date(month + "-01T00:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return d.toISOString().slice(0, 10);
}
const label = (n: number | null | undefined, key: string) =>
  n == null
    ? "—"
    : n.toLocaleString("en-US", key.endsWith("_usd") ? { style: "currency", currency: "USD" } : {});

export function BusinessSources({
  month,
  rows,
  replace,
}: {
  month: string;
  rows: string[][];
  replace: (rows: string[][]) => void;
}) {
  const [data, set] = useState<Data | null>(null);
  const [message, say] = useState("");
  const [busy, wait] = useState(true);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const ac = new AbortController();
    wait(true);
    fetch("/api/business?month=" + month, { cache: "no-store", signal: ac.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const d = await r.json();
        if (!ac.signal.aborted) {
          set(d);
          say("");
        }
      })
      .catch(() => {
        if (!ac.signal.aborted) {
          set(null);
          say("Shared data unavailable. Local draft preserved.");
        }
      })
      .finally(() => {
        if (!ac.signal.aborted) wait(false);
      });
    return () => ac.abort();
  }, [month, attempt]);
  const shared = data?.shared;
  const manual = shared?.manual;
  const different = JSON.stringify(rows) !== JSON.stringify(manual?.payload.rows);
  const end = endOfMonth(month);
  const through = end < todayPT() ? end : todayPT();
  const total = manual ? rollup(manual.payload.rows) : null;
  const score = data?.scorecard?.snapshot;
  async function post(input: Record<string, unknown>) {
    wait(true);
    say("");
    try {
      const response = await fetch("/api/business", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...input, month }),
      });
      const result = await response.json();
      if (!response.ok) {
        say(result.error || "Save unavailable.");
        return;
      }
      set((d) => d && { ...d, shared: result });
      say("Shared snapshot saved and read back.");
    } catch {
      say("Save unconfirmed. Reload before retrying.");
    } finally {
      wait(false);
    }
  }
  function share() {
    if (
      manual &&
      !confirm(
        "Save this month's full draft as the next shared revision? Blank fields will remain blank. Prior revisions are retained.",
      )
    )
      return;
    void post({ kind: "manual", revision: manual?.revision ?? 0, payload: { rows } });
  }
  async function load(source: Feed, revision: number, file: File) {
    try {
      if (file.size > 8192) throw Error();
      const payload = aggregateSchema.parse(JSON.parse(await file.text()));
      if (payload.source !== source || !payload.through.startsWith(month + "-")) throw Error();
      if (
        !confirm(
          "Save " +
            feedLabels[source] +
            " totals through " +
            payload.through +
            "?\n" +
            Object.entries(payload.metrics)
              .map(([k, v]) => k + " · " + label(v, k))
              .join("\n"),
        )
      )
        return;
      await post({ kind: "aggregate", payload, revision });
    } catch {
      say(
        "Import declined. Use the selected month's aggregate JSON template. Exclude all individual records.",
      );
    }
  }
  return (
    <>
      <section>
        <small>Shared business records · {month}</small>
        <div className="biz-bar">
          <button disabled={busy} onClick={() => retry((n) => n + 1)}>
            {busy ? "Checking…" : "Reload shared data"}
          </button>
          <button
            disabled={!shared || busy || !different || rows.every((r) => r.every((v) => !v))}
            onClick={share}
          >
            Save draft to Bright OS
          </button>
          {manual && different && (
            <button
              disabled={busy}
              onClick={() => {
                if (
                  rows.every((r) => r.every((v) => !v)) ||
                  confirm("Replace the selected month's local draft with the shared revision?")
                )
                  replace(manual.payload.rows);
              }}
            >
              Load shared month
            </button>
          )}
          <span role="status" className={message.includes("read back") ? "biz-checked" : "biz-delta"}>
            {message}
          </span>
        </div>
        {manual ? (
          <>
            <p>
              Shared manual totals · revision {manual.revision} · {stamp(manual.recorded_at)} · {total?.count}{" "}
              of 7 sources · net {label(total?.net == null ? null : total.net / 100, "net_usd")}
            </p>
            {different ? (
              <details>
                <summary className="biz-delta">
                  Draft differs from shared totals. Compare before saving.
                </summary>
                {manual.payload.rows.map((r, i) =>
                  r.map(
                    (v, j) =>
                      v !== rows[i][j] && (
                        <p key={i + "-" + j}>
                          {sources[i]} · {fields[j]} · shared {v || "—"} / local {rows[i][j] || "—"}
                        </p>
                      ),
                  ),
                )}
              </details>
            ) : (
              <p className="biz-checked">Draft matches the shared month.</p>
            )}
          </>
        ) : (
          !busy && (
            <p>
              {shared
                ? "No manual snapshot for this month."
                : "Shared storage unavailable. Check migration and sign-in. Local CSV and vault tools remain available."}
            </p>
          )
        )}
        <p>
          Source totals stay separate for reconciliation. A contact, page view, click or analytics event alone
          cannot verify attendance or payment. Only paid commissions represent affiliate cash received.
        </p>
        {data?.partial && <p role="alert">Some existing reports could not be read.</p>}
        <div className="biz-feeds">
          {feeds.map((source) => {
            const item = shared?.feeds.find((f) => f.payload.source === source);
            const m = item?.payload.metrics;
            const diff = item ? reconciliation(item.payload, rows) : [];
            const google = source === "ga4" || source === "gsc";
            const ready = google && data?.configured[source];
            const revision = item?.revision ?? 0;
            return (
              <section key={source}>
                <h2>{feedLabels[source]}</h2>
                <small className={item ? "biz-checked" : ""}>
                  {item ? item.origin + " · revision " + revision : "No snapshot"}
                </small>
                {item && (
                  <p>
                    Month through {item.payload.through} ·{" "}
                    {item.payload.through === end ? "Month end" : "Partial month"}
                    <br />
                    Recorded {stamp(item.recorded_at)}
                  </p>
                )}
                {google && (
                  <p>
                    {ready ? "Credentials configured · verify by refreshing" : "Google source unconfigured"}
                  </p>
                )}
                {source === "ghl" && (
                  <p>
                    {data?.waitlist
                      ? "Latest waitlist count · " + data.waitlist.total + " · " + stamp(data.waitlist.at)
                      : "No waitlist count on file"}
                  </p>
                )}
                <dl>
                  {feedFields[source].map((k) => (
                    <div key={k} style={{ display: "contents" }}>
                      <dt>{k.replaceAll("_", " ").replace(/usd$/, "USD")}</dt>
                      <dd>{label(m?.[k], k)}</dd>
                    </div>
                  ))}
                </dl>
                {source === "gsc" && (
                  <p>
                    CTR ·{" "}
                    {m?.impressions && m.clicks != null
                      ? ((100 * m.clicks) / m.impressions).toFixed(2) + "%"
                      : "—"}
                  </p>
                )}
                {diff.length > 0 && (
                  <p role="alert">Compare reporting windows and check {diff.join(", ")} against the draft.</p>
                )}
                {ready && (
                  <button
                    disabled={busy || !shared || month > todayPT().slice(0, 7)}
                    onClick={() => void post({ kind: "google", revision, source })}
                  >
                    Refresh from Google
                  </button>
                )}
                <details>
                  <summary>Import aggregate JSON</summary>
                  <p>
                    Month-to-date counts and USD only. Leave unknowns null. No contact lists or appointment
                    exports.
                  </p>
                  <pre>{aggregateTemplate(source, month > through.slice(0, 7) ? end : through)}</pre>
                  <input
                    aria-label={"Import " + source}
                    type="file"
                    accept=".json"
                    disabled={!shared || busy || month > todayPT().slice(0, 7)}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) void load(source, revision, f);
                    }}
                  />
                </details>
              </section>
            );
          })}
        </div>
        <p>Latest SEO receipt · {data?.seoAt ? stamp(data.seoAt) : "Unavailable"}</p>
        {score ? (
          <p>
            Separate scorecard · {score.start} to {score.end} · {score.sessions ?? "—"} sessions ·{" "}
            {score.bookingClicks ?? "—"} booking clicks · {score.confirmedBookings ?? "—"} confirmed bookings
          </p>
        ) : (
          <p>No structured website scorecard. Narrative receipts remain in Automations.</p>
        )}
      </section>
    </>
  );
}
