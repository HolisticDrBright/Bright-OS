"use client";

import PracticeTotals from "./PracticeTotals";
import { useState } from "react";
import { emptyBook, fields, fromCSV, monthsFor, rollup, sources, toCSV, totals, validEntry } from "./business";
import "./business.css";

import {BusinessSources} from "./BusinessSources";
import {todayPT} from "@/lib/business-metrics";
const draftKey=(year:number)=>"bright-os.business."+year+".v1";
const notes = [
  "Jane · Count completed in-person appointments only.",
  "Practice Better · Count completed virtual appointments only.",
  "Store · Record paid orders as conversions. Exclude test orders.",
  "App analytics · Use first activations as leads and day-seven returns as conversions.",
  "Sales · Count held audits and signed projects.",
  "Employer outreach · Count discovery calls held and paid pilots.",
  "Executive outreach · Count introductions held and signed engagements.",
];
const usd = new Intl.NumberFormat("en-US", {style: "currency", currency: "USD"});
const money = (cents: number | null) => cents === null ? "—" : usd.format(cents / 100);

function initial(year:number) {
  try {
    const csv = localStorage.getItem(draftKey(year));
    return { book: csv ? fromCSV(csv,year) : emptyBook(), blocked: false };
  } catch {
    return { book: emptyBook(), blocked: true };
  }
}

export default function BusinessView() {
  const [year,setYear]=useState(()=>Number(todayPT().slice(0,4)));
  return <YearBook key={year} year={year} setYear={setYear}/>;
}
function YearBook({year,setYear}:{year:number;setYear:(year:number)=>void}){
  const months=monthsFor(year);
  const [state, setState] = useState(()=>initial(year));
  const [month, setMonth] = useState(Math.max(0,months.indexOf(todayPT().slice(0,7))));
  const [source, setSource] = useState(0);
  const [message, setMessage] = useState("");
  const { book, blocked } = state;
  const start = month * sources.length;
  const rows = book.slice(start, start + sources.length);
  const row = rows[source];
  const metric = totals(row);
  const all = rollup(rows);
  const clinic = rollup(rows.slice(0, 2));

  function save(next: string[][]) {
    let failed = blocked;
    if (!failed) {
      try { localStorage.setItem(draftKey(year), toCSV(next,year)); }
      catch { failed = true; }
    }
    setState({ book: next, blocked: failed });
    setMessage("");
  }

  function edit(i: number, value: string) {
    if (!validEntry(value, i)) {
      setMessage(i < 6 ? "Use a whole count from 0 to one trillion." : "Use a nonnegative dollar amount with up to two decimals.");
      return;
    }
    const next = book.slice();
    next[start + source] = row.map((x, j) => i === j ? value : x);
    save(next);
  }

  const [saving, setSaving] = useState(false);
  async function snapshot() {
    const selected = months[month];
    setSaving(true);
    try {
      const response = await fetch("/api/business/vault", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month: selected, rows }),
      });
      const result = await response.json();
      setMessage(response.ok && result.path ? "Saved " + result.path : result.error || "Could not save the report.");
    } catch {
      setMessage("Could not confirm the vault write. Check the vault before retrying.");
    } finally { setSaving(false); }
  }

  function download() {
    const link = document.createElement("a");
    const url = URL.createObjectURL(new Blob(["\uFEFF", toCSV(book,year)], {type: "text/csv;charset=utf-8"}));
    link.href = url;
    link.download = "Bright-"+year+"-totals.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function restore(file: File) {
    try {
      if (file.size > 100000) throw Error();
      const next = fromCSV(await file.text(),year);
      if (!window.confirm("Replace all 12 months in this browser with " + file.name + "?")) return;
      save(next);
      setMessage("Restored all 84 monthly source rows.");
    } catch {
      setMessage("Import declined. Use an unmodified matching annual dashboard CSV export.");
    }
  }

  return <main className="biz">
    <header>
      <div><small>OPERATIONS / {year}</small><h1>Business dashboard</h1></div>
      <div className="biz-actions">
        <select aria-label="Reporting year" value={year} onChange={e=>{if(!blocked||confirm("Local storage failed. Export before switching years. Leave this draft?"))setYear(Number(e.target.value))}}>
         {Array.from({length:Math.max(2028,Number(todayPT().slice(0,4))+1)-2025},(_,i)=><option key={i}>{2026+i}</option>)}
        </select>
        <select aria-label="Reporting month" value={month} onChange={e => setMonth(Number(e.target.value))}>
          {months.map((m, i) => <option key={m} value={i}>{new Date(year, i, 1).toLocaleString("en-US", {month:"long", year:"numeric"})}</option>)}
        </select>
        <button onClick={snapshot} disabled={saving || rows.every(r => r.every(x => !x))}>{saving ? "Saving…" : "Save draft to vault"}</button>
        <button onClick={download}>Export CSV</button>
        <label className="biz-file">Import CSV<input type="file" accept=".csv" onChange={e => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void restore(file);
        }} /></label>
      </div>
    </header>
    <p>Browser draft · manual totals. Leave unknowns blank and enter 0 for verified zeros. Keep patient and customer details out.</p>
    <p role="status">{blocked ? "Storage unavailable. Export before leaving this view." : "Autosaved on this browser. Save a month as a vault note or export all months to CSV."} {message}</p>
    <div className="biz-summary">
      <section><small>Draft net collections</small><strong>{money(all.net)}</strong>{all.count} / 7 sources reported</section>
      <section><small>Clinic subtotal</small><strong>{money(clinic.net)}</strong>{clinic.count} / 2 visit types reported</section>
      <section><small>Selected source after costs</small><strong>{money(metric.afterCosts)}</strong>{sources[source]}</section>
    </div>
    <div className="biz-body">
      <section><h2>Monthly collections</h2>
        {sources.map((name,i) => <button key={name} aria-pressed={source === i} onClick={() => {setSource(i);setMessage("");}}>
          <span>{name}</span><b>{money(totals(rows[i]).net)}</b>
        </button>)}
      </section>
      <section><h2>{sources[source]}</h2><p>{notes[source]}</p>
        <div className="biz-fields">{fields.map((name,i) =>
          <label key={name}>{name}<input type="text" inputMode={i < 6 ? "numeric" : "decimal"} placeholder="—"
            value={row[i]} onChange={e => edit(i, e.target.value)} /></label>)}</div>
        {source === 2 || source === 3 ? <p>Leave appointment fields blank.</p> :
          <p>Attendance · {metric.attendance === null ? "—" : (100 * metric.attendance).toFixed(1) + "%"} of visits or meetings due</p>}
        {metric.gap !== null && metric.gap !== 0 && <p role="alert">Reconcile due against held, cancelled and missed. Difference: {metric.gap}.</p>}
      </section>
    </div>
    <p>Count rescheduled visits once on the final date. Record each payment once with the collecting source. Net collections subtract refunds. After costs also subtracts entered costs.</p>
    <PracticeTotals />
    <BusinessSources key={months[month]} month={months[month]} rows={rows} replace={replacement=>{
       const next=book.slice();next.splice(start,sources.length,...replacement);save(next);
    }}/>
    <nav aria-label="Business tools">
      <a href="https://login.healthexpertsalliance.io/v2/location/jLG1TNDDaVpR5AztqX4F/opportunities/pipeline">Pipelines ↗</a>
      <a href="https://login.healthexpertsalliance.io/v2/location/jLG1TNDDaVpR5AztqX4F/settings/tags?query=b27-&page=1">Tags ↗</a>
      <a href="https://login.healthexpertsalliance.io/v2/location/jLG1TNDDaVpR5AztqX4F/reporting/reports/view/6b1f6526d2d7f00ea9ab1122">Clinic report ↗</a>
    </nav>
  </main>;
}
