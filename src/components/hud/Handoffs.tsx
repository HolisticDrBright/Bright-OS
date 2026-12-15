"use client";
import { useState, useRef } from "react";
import type { TaskWithRels, useHud } from "./data";
import { isReport, role, roster, reportStream, relayState, staleRelay } from "@/lib/relay";
import "./handoffs.css";
import type { Draft } from "@/lib/planning";
import { taskNote } from "@/lib/knowledge";
import { Related } from "./Workflow";
type Action = "acknowledge" | "result" | "verify" | "return";
const person = (value: unknown) => role(value) || "Unassigned";
const when = (time: unknown) =>
  new Date(String(time)).toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " PT";

export default function Handoffs({ hud, draft }: { draft?: Draft; hud: ReturnType<typeof useHud> }) {
  const requestId = useRef<string | null>(null);
  const [to, target] = useState(draft?.to && draft.to !== "Dr. Bright" ? draft.to : "Cowork"),
    [brand, assign] = useState(draft?.brand ?? ""),
    [parent, link] = useState<TaskWithRels | null>(
      [...hud.tasks, ...hud.reports].find((t) => t.id === draft?.parent) ?? null,
    );
  const [section, view] = useState("Open"),
    [recipient, filter] = useState("All"),
    [stream, select] = useState("All");
  const [msg, say] = useState(""),
    [busy, wait] = useState(false),
    [title, setTitle] = useState(draft?.title ?? "");
  const [body, write] = useState(draft?.body ?? ""),
    [criteria, define] = useState(draft?.criteria ?? "");
  const [expanded, toggle] = useState(!!draft);
  const overdue = (t: TaskWithRels) => Boolean(t.due_at && Date.parse(t.due_at) < Date.now());
  const all = [...hud.tasks.filter((t) => t.frontmatter?.relay_to), ...hud.reports];
  const streams = Array.from(new Set(hud.reports.map(reportStream).filter(Boolean))).sort();
  const closed = (t: TaskWithRels) => ["verified", "shipped"].includes(t.status);
  const visible = all.filter((t) => {
    if (recipient !== "All" && role(t.frontmatter?.relay_to) !== recipient) return false;
    if (section === "Reports") return isReport(t) && (stream === "All" || stream === reportStream(t));
    if (isReport(t)) return false;
    if (section === "Review") return relayState(t) === "Ready for review";
    if (section === "Overdue") return !closed(t) && overdue(t);
    if (section === "Attention")
      return (
        !closed(t) &&
        (staleRelay(t, Date.now()) ||
          ["Vault note missing", "Blocked"].includes(relayState(t)) ||
          !!(t.frontmatter?.relay_feedback && !t.frontmatter?.relay_result))
      );
    return !isReport(t) && (section === "Closed" ? closed(t) : !closed(t));
  });
  async function send(method: "POST" | "PATCH", payload: unknown) {
    wait(true);
    try {
      const res = await fetch("/api/handoffs", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        say((await res.json()).error || "Check the current handoff.");
        hud.refresh();
        return false;
      }
      say(
        method === "POST"
          ? "Queued. Waiting for the vault watcher."
          : "Recorded. The next sync will update the note.",
      );
      hud.refresh();
      return true;
    } catch {
      say("Save unconfirmed. Refresh before retrying.");
      return false;
    } finally {
      wait(false);
    }
  }
  async function create(form: HTMLFormElement) {
    const f = new FormData(form),
      due = f.get("due");
    requestId.current ??= crypto.randomUUID();
    if (
      await send("POST", {
        requestId: requestId.current,
        to,
        brand: brand || null,
        title,
        body: f.get("body"),
        criteria: f.get("criteria"),
        parent: parent?.id ?? null,
        due: due ? new Date(String(due)).toISOString() : null,
      })
    ) {
      requestId.current = null;
      link(null);
      setTitle("");
      write("");
      define("");
      toggle(false);
      assign("");
      form.reset();
      view("Open");
      filter("All");
    }
  }
  async function act(t: TaskWithRels, action: Action) {
    const note =
      action === "acknowledge"
        ? undefined
        : window.prompt(
            action === "verify"
              ? "What did you verify against the requested criteria?"
              : action === "return"
                ? "What needs another pass?"
                : "Add the result and supporting evidence.",
          );
    if (action !== "acknowledge" && !note?.trim()) return;
    await send("PATCH", { id: t.id, version: t.updated_at, action, note });
  }
  return (
    <div className="relay">
      <h2>Shared handoffs</h2>
      <p>
        Sync confirms delivery only. Recipients acknowledge their own work. Dr. Bright verifies evidence. Keep
        patient data and credentials out.
      </p>
      <details id="relay-compose" open={expanded} onToggle={(e) => toggle(e.currentTarget.open)}>
        <summary>New handoff {parent ? " · linked to " + parent.title : ""}</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void create(e.currentTarget);
          }}
        >
          <label>
            From Dr. Bright to{" "}
            <select aria-label="Recipient" value={to} onChange={(e) => target(e.target.value)}>
              {roster.slice(0, 3).map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            Business{" "}
            <select value={brand} onChange={(e) => assign(e.target.value)}>
              <option value="">Across businesses</option>
              {hud.brands.map((b) => (
                <option value={b.id} key={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Due · device time <input type="datetime-local" name="due" />
          </label>
          <input
            aria-label="Project"
            placeholder="Task title"
            required
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <textarea
            aria-label="Handoff brief"
            required
            placeholder="Brief, blockers and next step"
            name="body"
            value={body}
            onChange={(e) => write(e.target.value)}
            maxLength={6000}
            rows={3}
          />
          <input
            aria-label="Verification criteria"
            required
            placeholder="What will verify this work?"
            name="criteria"
            value={criteria}
            onChange={(e) => define(e.target.value)}
            maxLength={500}
          />
          <Related notes={all.map(taskNote)} input={title} />
          <button disabled={busy}>Queue handoff</button>
          {parent && (
            <button type="button" onClick={() => link(null)}>
              Unlink original
            </button>
          )}
        </form>
      </details>
      <div role="status">{msg}</div>
      <nav>
        {["Open", "Review", "Overdue", "Attention", "Closed", "Reports"].map((k) => (
          <button key={k} aria-pressed={section === k} onClick={() => view(k)}>
            {k}
          </button>
        ))}
        <select aria-label="Filter recipient" value={recipient} onChange={(e) => filter(e.target.value)}>
          {["All", ...roster].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        {section === "Reports" && (
          <select aria-label="Report stream" value={stream} onChange={(e) => select(e.target.value)}>
            {["All", ...streams].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        )}
        <button onClick={hud.refresh}>Refresh</button>
      </nav>
      {hud.coreError ? (
        <p role="alert">Refresh failed. Results may be stale.</p>
      ) : (
        <p>{visible.length} matching · up to 500 tasks and 300 recent reports</p>
      )}
      {visible.map((t) => {
        const fm = t.frontmatter ?? {};
        const p = all.find((x) => x.id === fm.relay_parent);
        const state = relayState(t);
        const sender = person(fm.relay_from),
          receiver = person(fm.relay_to);
        return (
          <details key={t.id} id={"relay-" + t.id}>
            <summary>
              {sender} → {receiver} · {t.title} · <b>{state}</b>{" "}
              {overdue(t) && !closed(t) && !isReport(t) ? "· Overdue " : ""}
              {staleRelay(t, Date.now()) ? "· Over 24h" : ""}
            </summary>
            <p>
              Created {when(t.created_at)} · {t.due_at ? "Due " + when(t.due_at) : "No deadline"} ·{" "}
              {hud.brands.find((b) => b.id === t.brand_id)?.name || "Across businesses"}
            </p>
            <p>
              {t.obsidian_path} ·{" "}
              {fm.brightos_synced_at ? "Synced " + when(fm.brightos_synced_at) : "Awaiting sync"}
            </p>
            {Boolean(fm.relay_parent) && <p>Original · {p?.title || String(fm.relay_parent)}</p>}
            <p style={{ whiteSpace: "pre-wrap" }}>{String(fm.relay_text ?? "")}</p>
            {Boolean(fm.relay_criteria) && <p>Verify · {String(fm.relay_criteria)}</p>}
            {Boolean(fm.relay_ack_at) && (
              <p>
                Acknowledgment · {person(fm.relay_ack_by)} · {when(fm.relay_ack_at)} ·{" "}
                {fm.relay_ack_source === "app" ? "App" : "Self-reported in vault"}
              </p>
            )}
            {Boolean(fm.relay_previous_result) && <p>Prior result · {String(fm.relay_previous_result)}</p>}
            {Boolean(fm.relay_feedback) && <p>Returned · {String(fm.relay_feedback)}</p>}
            {Boolean(fm.relay_result) && <p>Evidence · {String(fm.relay_result)}</p>}
            {Boolean(fm.relay_verification) && <p>Verification · {String(fm.relay_verification)}</p>}
            {all
              .filter((child) => child.frontmatter?.relay_parent === t.id)
              .map((child) => (
                <p key={child.id}>
                  Linked · {child.title} · {relayState(child)}
                </p>
              ))}
            <nav>
              <button
                onClick={() =>
                  navigator.clipboard
                    .writeText(
                      t.title +
                        "\n" +
                        String(fm.relay_text ?? "") +
                        "\nVerification · " +
                        String(fm.relay_criteria ?? "Not specified") +
                        "\nReference · " +
                        String(t.obsidian_path ?? t.id),
                    )
                    .then(
                      () => say("Copied."),
                      () => say("Select the text manually."),
                    )
                }
              >
                Copy brief
              </button>
              <button
                disabled={busy || !!title}
                onClick={() => {
                  link(t);
                  toggle(true);
                  target(
                    role(sender) && sender !== "Dr. Bright"
                      ? sender
                      : receiver === "Dr. Bright"
                        ? "Codex"
                        : receiver,
                  );
                  setTitle(("Follow up · " + t.title).slice(0, 120));
                  assign(t.brand_id ?? "");
                  const root = document.querySelector<HTMLDetailsElement>("#relay-compose");
                  if (root) {
                    root.open = true;
                    root.scrollIntoView();
                  }
                }}
              >
                Delegate follow-up
              </button>
              {!closed(t) && !isReport(t) && (
                <>
                  {receiver === "Dr. Bright" && !fm.relay_ack_at && (
                    <button disabled={busy} onClick={() => act(t, "acknowledge")}>
                      Acknowledge
                    </button>
                  )}
                  {receiver === "Dr. Bright" && state === "Acknowledged" && (
                    <button disabled={busy} onClick={() => act(t, "result")}>
                      Record result
                    </button>
                  )}
                  {state === "Ready for review" && (
                    <>
                      <button disabled={busy} onClick={() => act(t, "verify")}>
                        Verify evidence
                      </button>
                      <button disabled={busy} onClick={() => act(t, "return")}>
                        Request revision
                      </button>
                    </>
                  )}
                </>
              )}
            </nav>
          </details>
        );
      })}
    </div>
  );
}
