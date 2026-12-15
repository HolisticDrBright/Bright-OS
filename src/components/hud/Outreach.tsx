"use client";
import { monitorIssue } from "./health";
import { useState, useEffect, useCallback } from "react";
type Thread = {
  thread_key: string;
  division: string;
  category: string;
  received_at: string;
  stage: string;
  revenue: number | null;
  reviewed_at: string | null;
};
type Feed = {
  rows: Thread[];
  total: number;
  monitor: { checked_at: string; details: Record<string, string> } | null;
};
const date = (x: string) =>
  new Date(x).toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
export default function Outreach() {
  const [data, set] = useState<Feed>(),
    [error, warn] = useState(""),
    [all, show] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/outreach", { cache: "no-store" });
      if (!r.ok) throw Error();
      set(await r.json());
      warn("");
    } catch {
      warn("Inbox monitor unavailable. Check Instantly directly.");
    }
  }, []);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 60000);
    return () => clearInterval(timer);
  }, [refresh]);
  async function save(t: Thread, stage: string) {
    let amount = null;
    if (
      ["booked", "won"].includes(stage) &&
      (t.category !== "Possible interest" ||
        !confirm("Have you verified this human reply and the outcome in Unibox?"))
    )
      return;
    if (stage === "won") {
      const input = window.prompt("Confirmed revenue in USD for this thread", String(t.revenue ?? ""));
      if (!input?.trim() || !/^\d+(\.\d{1,2})?$/.test(input.trim())) return;
      amount = Number(input);
    }
    if (t.stage === "won" && stage !== "won" && !confirm("Remove attributed revenue and change stage?"))
      return;
    try {
      const r = await fetch("/api/outreach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: t.thread_key,
          at: t.received_at,
          stage,
          amount,
          category: t.category,
          reviewed: t.reviewed_at,
          previous: t.stage,
        }),
      });
      if (!r.ok) throw Error();
      await refresh();
    } catch {
      warn("Update not confirmed. Refresh before retrying.");
    }
  }
  const m = data?.monitor,
    rows = data?.rows ?? [];
  const pending = rows.filter(
    (t) => !t.reviewed_at && !["Automated / bounce", "Declined"].includes(t.category),
  );
  const issue = monitorIssue(m, Date.now());
  const partial = !!issue || !!error || rows.length < (data?.total ?? 0);
  const qualified = rows.filter((t) => t.category === "Possible interest");
  const priority = (t: Thread) =>
    t.category.startsWith("Opt-out") ? 0 : t.category === "Possible interest" ? 1 : 2;
  return (
    <section style={{ marginBottom: 16 }}>
      <small>OUTREACH / INSTANTLY · READ ONLY</small>
      <h2>
        {!data && !error
          ? "Loading inbox…"
          : partial && !pending.length
            ? "Inbox coverage unknown"
            : pending.length + " stored threads to review"}
      </h2>
      {data && issue && <p role="alert">{issue} · Check Unibox for recent replies.</p>}
      {error && <p role="alert">{error}</p>}
      {m && (
        <>
          <p>
            Last attempt {date(m.checked_at)} PT{" "}
            {Date.now() - Date.parse(m.checked_at) > 3600000 ? "· STALE" : ""} · 30-day scan · Latest 500
            stored threads
          </p>
          {Object.entries(m.details ?? {}).map(([name, status]) => (
            <span
              key={name}
              style={{ marginRight: 18, color: status.includes("campaigns checked") ? "#8ee9d6" : "#ffc66d" }}
            >
              {name} · {status}
            </span>
          ))}
          <p>
            {qualified.filter((t) => t.stage === "booked").length} booked ·{" "}
            {qualified.filter((t) => t.stage === "won").length} won · $
            {(
              qualified
                .filter((t) => t.stage === "won")
                .reduce((n, t) => n + Math.round(Number(t.revenue || 0) * 100), 0) / 100
            ).toFixed(2)}{" "}
            attributed manually · {rows.length} of {data?.total} tracked
          </p>
        </>
      )}
      {rows.some((t) => ["booked", "won"].includes(t.stage) && t.category !== "Possible interest") && (
        <p role="alert">
          Prior outcomes with changed or ineligible categories are excluded. Check the thread before adjusting
          attribution.
        </p>
      )}
      {rows.length < (data?.total ?? 0) && (
        <p role="alert">Partial queue · totals cover only the loaded threads.</p>
      )}
      {partial && rows.length > 0 && (
        <p>Counts below reflect saved threads only. Recent replies may be missing.</p>
      )}
      {data &&
        (!partial || rows.length > 0) &&
        ["Bright Digital", "Corporate Wellness", "Executive Wellness"].map((group) => {
          const match = pending.filter((t) => t.division === group);
          if (partial && !match.length)
            return (
              <div className="ex-line" key={group}>
                {group} · coverage unverified
              </div>
            );
          return (
            <div className="ex-line" key={group}>
              {group}
              <small>
                {match.filter((t) => priority(t) === 0).length} opt-outs ·{" "}
                {match.filter((t) => priority(t) === 1).length} possible interest ·{" "}
                {match.filter((t) => priority(t) === 2).length} other reviews
              </small>
            </div>
          );
        })}
      <a
        style={{ color: "#76eaff" }}
        href="https://app.instantly.ai/app/unibox"
        target="_blank"
        rel="noreferrer"
      >
        Open Unibox
      </a>{" "}
      · <button onClick={() => show(!all)}>{all ? "Show review queue" : "Show all outcomes"}</button> ·{" "}
      <button onClick={refresh}>Refresh records</button>
      {(all ? rows : pending)
        .slice()
        .sort((a, b) => priority(a) - priority(b))
        .map((t) => (
          <details key={t.thread_key}>
            <summary>
              {t.division} · {t.category} · {date(t.received_at)} PT · {t.stage}
            </summary>
            <p>
              Verify in Unibox before acting. This updates Bright OS only. Thread {t.thread_key.slice(0, 8)}
            </p>
            {(t.category === "Possible interest"
              ? ["review", "handled", "booked", "won", "closed"]
              : ["review", "handled", "closed"]
            ).map((x) => (
              <button key={x} style={{ marginRight: 15 }} onClick={() => save(t, x)}>
                {x}
              </button>
            ))}
          </details>
        ))}
    </section>
  );
}
