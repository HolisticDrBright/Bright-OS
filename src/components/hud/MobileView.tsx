"use client";
import { useState } from "react";
import type { ViewCtx } from "./BrightOS";
import { todayPT } from "@/lib/business-metrics";

type Action = "approve" | "reject" | "discuss";
export default function MobileView({ hud, goTab }: ViewCtx) {
  const [choice, choose] = useState<{ id: string; action: Action; original: string }>(),
    [busy, wait] = useState(false),
    [message, say] = useState(""),
    [filter, show] = useState("All");
  async function confirm() {
    if (!choice || busy) return;
    wait(true);
    try {
      const r = await hud.decide(choice.id, choice.action);
      choose(undefined);
      say(
        r.ok
          ? "Recorded · " +
              { approve: "Approved", reject: "Rejected", discuss: "Discussion requested" }[choice.action]
          : (r.error ?? "Check current status."),
      );
      hud.refresh();
    } finally {
      wait(false);
    }
  }
  const label = { approve: "approval", reject: "rejection", discuss: "discussion" };
  const queue = hud.decisions.filter((d) => filter === "All" || d.status === filter);
  return (
    <main className="ex flow">
      <div className="ex-wrap approvals">
        <header>
          <div>
            <small>SUPERVISOR / HUMAN REVIEW</small>
            <h1>Approvals</h1>
          </div>
          <nav>
            <button onClick={() => goTab("analytics")}>Handoff evidence</button>
            <button onClick={hud.refresh}>Refresh</button>
          </nav>
        </header>
        <section>
          <h2>{hud.coreError ? "—" : hud.decisions.length} awaiting a decision</h2>
          <p>
            Review the impact and preview before confirming. Connected workflows may act on approvals. Discuss
            keeps the item open.
          </p>
          <nav>
            {["All", "pending", "discuss"].map((k) => (
              <button
                key={k}
                onClick={() => {
                  show(k);
                  choose(undefined);
                }}
                disabled={busy}
                aria-pressed={k === filter}
              >
                {k === "discuss" ? "Discussion" : k === "pending" ? "Pending" : k}
              </button>
            ))}
          </nav>
          <div role="status">{message}</div>
          {hud.coreError && <p role="alert">Refresh failed. Decisions are locked until data is current.</p>}
          {hud.decisions.length >= 200 && <p role="alert">Showing the oldest 200 requests.</p>}
          {!queue.length && !hud.coreError && hud.loaded && <p>No requests in this view.</p>}
        </section>
        {queue.map((d) => {
          const snapshot = JSON.stringify([
            d.status,
            d.title,
            d.impact_dollars_estimate,
            d.impact_note,
            d.preview_md,
          ]);
          const selected = choice?.id === d.id;
          return (
            <section key={d.id}>
              <small>
                {d.status.toUpperCase()} · {todayPT(new Date(d.created_at))} PT ·{" "}
                {d.agents?.name || "Unassigned"} · {d.brands?.name || "Across businesses"}
              </small>
              <h2>{d.title}</h2>
              <p>
                {d.impact_note || "Impact unknown"} ·{" "}
                {d.impact_dollars_estimate == null
                  ? "No cost estimate"
                  : "Estimated $" + d.impact_dollars_estimate}
              </p>
              {d.preview_md ? (
                <div className="ex-body">{d.preview_md}</div>
              ) : (
                <p className="warn">No preview supplied. Ask for evidence if needed.</p>
              )}
              {selected ? (
                <aside className="prior">
                  {choice.original !== snapshot ? (
                    <p role="alert">Request changed. Review again.</p>
                  ) : (
                    <>
                      <strong>Confirm {label[choice.action]} for this request?</strong>
                      <p>
                        {choice.action === "reject"
                          ? "Linked work awaiting approval will return to progress."
                          : "This records your decision in Bright OS."}
                      </p>
                    </>
                  )}
                  <nav>
                    <button
                      disabled={busy || hud.coreError || choice.original !== snapshot}
                      className="primary"
                      onClick={confirm}
                    >
                      Confirm {label[choice.action]}
                    </button>
                    <button disabled={busy} onClick={() => choose(undefined)}>
                      Cancel
                    </button>
                  </nav>
                </aside>
              ) : (
                <nav>
                  {(["approve", "discuss", "reject"] as const).map((action) => (
                    <button
                      key={action}
                      disabled={busy || hud.coreError || (action === "discuss" && d.status === "discuss")}
                      onClick={() => {
                        say("");
                        choose({ id: d.id, action, original: snapshot });
                      }}
                    >
                      {action[0].toUpperCase() + action.slice(1)}
                    </button>
                  ))}
                </nav>
              )}
            </section>
          );
        })}
      </div>
    </main>
  );
}
