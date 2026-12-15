"use client";
import { useRef, useState } from "react";
import {
  businessOptions,
  channels,
  salesStages,
  testStages,
  submission,
  type Entry,
  type Plan,
} from "@/lib/planning";
import { roster } from "@/lib/relay";
import type { Note } from "@/lib/knowledge";
import { Related } from "./Workflow";

export type Edit = { kind: Plan["kind"]; entry?: Entry; source?: Note };
function Field({
  label,
  name,
  value,
  type = "text",
  optional = false,
  max = 120,
  step = "any",
  locked = false,
}: {
  label: string;
  name: string;
  value?: string | number | null;
  type?: string;
  optional?: boolean;
  max?: number;
  step?: string;
  locked?: boolean;
}) {
  return (
    <label>
      {label}
      {optional ? " · optional" : ""}
      <input
        name={name}
        type={type}
        required={!optional}
        defaultValue={value ?? ""}
        maxLength={max}
        step={type === "number" ? step : undefined}
        readOnly={locked}
      />
    </label>
  );
}
function Choice({
  label,
  name,
  value,
  options,
}: {
  label: string;
  name: string;
  value?: string;
  options: readonly string[];
}) {
  return (
    <label>
      {label}
      <select name={name} required defaultValue={value ?? ""}>
        <option value="">Choose…</option>
        {options.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
}
export function PlanEditor({
  edit,
  notes,
  finish,
  close,
  available,
  brands,
}: {
  brands: string[];
  edit: Edit;
  notes: Note[];
  finish: (title: string) => void;
  close: () => void;
  available: boolean;
}) {
  const { entry, source, kind } = edit,
    p = entry?.payload;
  const opportunity = p?.kind === "opportunity" ? p : undefined;
  const test = p?.kind === "experiment" ? p : undefined;
  const sales = kind === "opportunity";
  const [title, rename] = useState(p?.title ?? ""),
    [busy, wait] = useState(false),
    [message, say] = useState("");
  const id = useRef<string | undefined>(entry?.id);
  async function save(form: HTMLFormElement) {
    const f = new FormData(form);
    const num = (k: string) => (f.get(k) ? Number(f.get(k)) : null);
    const amount = num("amount");
    if (amount !== null && !/^\d+(\.\d{1,2})?$/.test(String(f.get("amount")))) {
      say("Enter a positive dollar amount with at most two decimal places, or zero.");
      return;
    }
    id.current ??= crypto.randomUUID();
    const input = {
      id: id.current,
      revision: entry?.revision ?? 0,
      payload: {
        kind,
        title,
        business: p?.business ?? f.get("business"),
        owner: f.get("owner"),
        stage: f.get("stage"),
        due: f.get("due"),
        next: f.get("next"),
        sourceId: p?.sourceId ?? source?.task?.id ?? null,
        ...(sales
          ? {
              channel: f.get("channel"),
              cents: amount === null ? null : Math.round(amount * 100),
              chance: num("chance"),
              expected: f.get("expected") || null,
            }
          : {
              hypothesis: f.get("hypothesis"),
              measure: f.get("measure"),
              baseline: num("baseline"),
              target: num("target"),
              stop: f.get("stop"),
              actual: num("actual"),
              evidence: f.get("evidence") || null,
            }),
      },
    };
    const checked = submission.safeParse(input);
    if (!checked.success) {
      say(checked.error.issues[0].message);
      return;
    }
    wait(true);
    say("");
    try {
      const r = await fetch("/api/planning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(checked.data),
      });
      const response = await r.json();
      if (!r.ok) {
        say(response.error || "Check the record.");
        return;
      }
      if (response.entry?.revision !== input.revision + 1 || response.entry.id !== input.id) throw Error();
      finish(checked.data.payload.title);
    } catch {
      say("Save unconfirmed. Check the current revision before retrying.");
    } finally {
      wait(false);
    }
  }
  return (
    <section className="ex-hero">
      <small>{entry ? "EDIT · REVISION " + entry.revision : "NEW RECORD"}</small>
      <h2>{sales ? "Opportunity" : "Experiment"}</h2>
      <p>
        Business-level details only. Exclude personal details, patient information, email text and
        credentials. The title and business stay fixed after saving.
      </p>
      {source && <p>Linked record · {source.path}</p>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save(e.currentTarget);
        }}
      >
        <fieldset disabled={busy}>
          <label>
            Title
            <input
              value={title}
              onChange={(e) => rename(e.target.value)}
              required
              maxLength={120}
              readOnly={!!entry}
              placeholder={sales ? "Example · Q1 workshop proposal" : "Example · Booking page headline"}
            />
          </label>
          {!entry && <Related notes={notes} input={title} />}
          <div className="fields">
            {p ? (
              <Field label="Business" name="business" value={p.business} locked />
            ) : (
              <Choice label="Business" name="business" options={businessOptions(brands)} />
            )}
            <Choice label="Owner" name="owner" options={roster} value={p?.owner ?? "Dr. Bright"} />
            <Choice
              label="Stage"
              name="stage"
              options={sales ? salesStages : testStages}
              value={p?.stage ?? (sales ? "Discovery" : "Proposed")}
            />
            <Field
              label={sales ? "Next action due · PT" : "Review date · PT"}
              type="date"
              name="due"
              value={p?.due}
            />
          </div>
          {sales ? (
            <>
              <div className="fields">
                <Choice label="Source" name="channel" options={channels} value={opportunity?.channel} />
                <Field
                  label="Deal value · USD"
                  name="amount"
                  type="number"
                  optional
                  step="0.01"
                  value={opportunity?.cents == null ? null : opportunity.cents / 100}
                />
                <Field
                  label="Win probability · %"
                  type="number"
                  name="chance"
                  step="1"
                  optional
                  value={opportunity?.chance}
                />
                <Field
                  label="Expected close · PT"
                  type="date"
                  name="expected"
                  optional
                  value={opportunity?.expected}
                />
              </div>
              <p>
                Use one entry per opportunity. Only active opportunities with a value, probability and
                expected close enter the forecast. Wins require a confirmed value.
              </p>
            </>
          ) : (
            <>
              <Field label="Hypothesis" name="hypothesis" value={test?.hypothesis} max={400} />
              <div className="fields">
                <Field label="Metric and unit" name="measure" value={test?.measure} max={90} />
                <Field type="number" label="Baseline" name="baseline" value={test?.baseline} />
                <Field type="number" label="Target" name="target" value={test?.target} />
                <Field type="number" label="Observed" name="actual" optional value={test?.actual} />
              </div>
              <Field label="Stop rule" name="stop" value={test?.stop} max={300} />
              <label>
                Evidence and decision rationale
                <textarea
                  name="evidence"
                  maxLength={500}
                  defaultValue={test?.evidence ?? ""}
                  placeholder="Include the measurement window, sample size and source before recording results."
                />
              </label>
            </>
          )}
          <label>
            Next step
            <textarea name="next" required maxLength={400} defaultValue={p?.next} rows={2} />
          </label>
          <p role="alert">{message}</p>
          <nav>
            <button className="primary" disabled={!available}>
              {busy ? "Saving…" : "Save " + kind}
            </button>
            <button type="button" onClick={close}>
              Cancel
            </button>
          </nav>
        </fieldset>
      </form>
    </section>
  );
}
