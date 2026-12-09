"use client";

import type { useHud } from "./data";
import { C, F } from "./theme";

function Telemetry({ hud }: { hud: ReturnType<typeof useHud> }) {
  const m = hud.metrics;
  if (!m) {
    return <div style={{ padding: 40, fontFamily: F.mono, color: C.dim }}>loading telemetry…</div>;
  }

  const models = m.by_model_30d;
  const totalModel = models.reduce((a, x) => a + x.cost_usd, 0);
  const donutColors = [C.arc, C.cyan, C.gold, C.violet, C.green];
  let acc = 0;
  const donutStops = models
    .map((x, i) => {
      const from = acc;
      acc += totalModel > 0 ? (x.cost_usd / totalModel) * 100 : 0;
      return `${donutColors[i % donutColors.length]} ${from.toFixed(1)}% ${acc.toFixed(1)}%`;
    })
    .join(",");

  const maxCell = Math.max(0.01, ...m.cost_heatmap_30d.flatMap((r) => r.days.map((d) => d.cost_usd)));
  const quality = m.quality_weekly;
  const maxCpo = Math.max(0.01, ...m.cost_per_outcome.map((c) => c.cost_per_outcome_usd ?? 0));

  return (
    <div style={{ position: "relative", zIndex: 5, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,360px),1fr))", gridTemplateRows: "auto auto", gap: 12, padding: "14px 16px", height: "auto", overflowY: "auto", animation: "fadeUp .4s ease-out both" }}>
      {/* 30-day cost heatmap */}
      <div className="hud-panel hud-corners hud-corners-tl-only" style={{ padding: 14 }}>
        <div style={{ fontFamily: F.rajdhani, fontWeight: 700, fontSize: 11, letterSpacing: ".22em", color: C.cyan, marginBottom: 12 }}>
          30-DAY COST HEATMAP · $ PER AGENT-DAY
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {m.cost_heatmap_30d.map((r) => (
            <div key={r.agent_id} style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <div style={{ width: 90, fontFamily: F.orbitron, fontWeight: 700, fontSize: 9.5, color: C.secondary, flex: "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {r.agent_name.split(" ")[0]}
              </div>
              <div style={{ display: "flex", gap: 3, flex: 1 }}>
                {r.days.map((d) => (
                  <div key={d.day} title={`${d.day} · $${d.cost_usd.toFixed(2)}`} style={{ flex: 1, height: 16, borderRadius: 2, background: `rgba(0,212,255,${(0.05 + (d.cost_usd / maxCell) * 0.8).toFixed(2)})` }} />
                ))}
              </div>
              <div style={{ width: 56, textAlign: "right", fontFamily: F.mono, fontSize: 10, color: C.gold, flex: "none" }}>${r.total_usd.toFixed(0)}</div>
            </div>
          ))}
          {m.cost_heatmap_30d.length === 0 && <div style={{ fontFamily: F.mono, fontSize: 10, color: C.dim }}>no sessions logged yet</div>}
        </div>
      </div>

      {/* token burn by model */}
      <div className="hud-panel hud-corners hud-corners-tl-only" style={{ padding: 14 }}>
        <div style={{ fontFamily: F.rajdhani, fontWeight: 700, fontSize: 11, letterSpacing: ".22em", color: C.cyan, marginBottom: 12 }}>TOKEN BURN BY MODEL · 30D</div>
        <div style={{ display: "flex", gap: 20, alignItems: "center" }}>
          <div style={{ position: "relative", width: 130, height: 130, flex: "none", borderRadius: "50%", background: totalModel > 0 ? `conic-gradient(${donutStops})` : "rgba(255,255,255,.06)", WebkitMask: "radial-gradient(closest-side,transparent 62%,#000 63%)", mask: "radial-gradient(closest-side,transparent 62%,#000 63%)" }} />
          <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
            {models.map((x, i) => (
              <div key={x.model} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <div style={{ width: 10, height: 10, borderRadius: 2, background: donutColors[i % donutColors.length] }} />
                <span style={{ fontFamily: F.rajdhani, fontWeight: 600, fontSize: 12, color: C.body }}>{x.model.replace("claude-", "").toUpperCase()}</span>
                <span style={{ fontFamily: F.mono, fontSize: 11, color: C.dim }}>
                  {x.pct}% · ${x.cost_usd.toFixed(2)}
                </span>
              </div>
            ))}
            {models.length === 0 && <div style={{ fontFamily: F.mono, fontSize: 10, color: C.dim }}>no burn yet</div>}
          </div>
        </div>
        <div style={{ marginTop: 10, fontFamily: F.mono, fontSize: 10, color: C.dim }}>
          TOTAL 30D SPEND: <span style={{ color: C.gold }}>${m.total_30d_usd.toFixed(2)}</span> · AVG ${(m.total_30d_usd / 30).toFixed(2)}/DAY · TODAY ${m.burn_today_usd.toFixed(2)}
        </div>
      </div>

      {/* quality scores */}
      <div className="hud-panel hud-corners hud-corners-tl-only" style={{ padding: 14 }}>
        <div style={{ fontFamily: F.rajdhani, fontWeight: 700, fontSize: 11, letterSpacing: ".22em", color: C.cyan, marginBottom: 12 }}>
          QUALITY SCORES · CODEX VERIFICATION PASS RATE
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 110 }}>
          {quality.map((q) => (
            <div key={q.week} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
              <div style={{ fontFamily: F.mono, fontSize: 9, color: q.avg_score != null ? C.green : C.dim }}>{q.avg_score ?? "·"}</div>
              <div style={{ width: "100%", borderRadius: "3px 3px 0 0", background: q.avg_score != null ? "linear-gradient(180deg,#3DF5A6,rgba(61,245,166,.15))" : "rgba(255,255,255,.05)", height: `${Math.round((q.avg_score ?? 4) * 0.85)}px` }} />
              <div style={{ fontFamily: F.mono, fontSize: 8.5, color: C.dim }}>{q.week}</div>
            </div>
          ))}
        </div>
      </div>

      {/* cost per outcome */}
      <div className="hud-corners" style={{ position: "relative", background: C.panel, backdropFilter: "blur(16px)", border: "1px solid rgba(255,184,77,.22)", borderRadius: 8, padding: 14, ["--corner-color" as string]: "rgba(255,184,77,.7)" }}>
        <div style={{ fontFamily: F.rajdhani, fontWeight: 700, fontSize: 11, letterSpacing: ".22em", color: C.gold, marginBottom: 12 }}>COST PER OUTCOME · BY BRAND</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {m.cost_per_outcome.map((cr) => (
            <div key={cr.brand} style={{ display: "grid", gridTemplateColumns: "150px 1fr 110px", gap: 10, alignItems: "center" }}>
              <div style={{ fontFamily: F.rajdhani, fontWeight: 600, fontSize: 12, color: C.body }}>{cr.brand}</div>
              <div style={{ height: 5, borderRadius: 3, background: "rgba(255,255,255,.06)", overflow: "hidden" }}>
                <div style={{ height: "100%", background: "linear-gradient(90deg,#FFB84D,#00D4FF)", width: `${Math.round(((cr.cost_per_outcome_usd ?? 0) / maxCpo) * 100)}%` }} />
              </div>
              <div style={{ textAlign: "right", fontFamily: F.mono, fontSize: 11, color: C.gold }}>
                {cr.cost_per_outcome_usd != null ? `$${cr.cost_per_outcome_usd.toFixed(2)} / ${cr.outcome_label}` : `$${cr.cost_usd_30d.toFixed(2)} · 0 outcomes`}
              </div>
            </div>
          ))}
          {m.cost_per_outcome.length === 0 && <div style={{ fontFamily: F.mono, fontSize: 10, color: C.dim }}>link tasks to brands to attribute spend</div>}
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";

export default function AnalyticsView({ hud }: { hud: ReturnType<typeof useHud> }) {
  const [usage, setUsage] = useState(["100","95","Reported Dec 8, 2026"]);
  const names=["Codex","Cowork","VA","Dr. Bright"];
  const alias=(x:unknown)=>x==="Claude"?"Cowork":x==="ChatGPT"?"Codex":String(x);
  const [to,setTo]=useState("Cowork");
  const [from,setFrom]=useState("Dr. Bright");
  const [project,setProject] = useState("");
  const [message,setMessage] = useState("");
  const [notice,setNotice] = useState("");
  const [busy,setBusy] = useState(false);
  const [filter,setFilter] = useState("All");
  useEffect(()=>{
    try {
      const saved = JSON.parse(localStorage.getItem("bright.usage.v1") || "null");
      if(Array.isArray(saved) && saved.length===3 && saved.every(x=>typeof x==="string")) setUsage(saved);
    } catch { setNotice("Local usage history unavailable."); }
  },[]);
  const [stream,setStream] = useState("All");
  const streams = ["All","Social","Studio","Sales","Evidence","Conversion"];
  const recipientRows = hud.tasks.filter(t=>names.includes(alias(t.frontmatter?.relay_to)) &&
    (filter==="All" || alias(t.frontmatter.relay_to)===filter));
  const matches = (title:string,key:string) => key==="All" || title.toLowerCase().startsWith("bright os "+key.toLowerCase()+" review ");
  const rows = recipientRows.filter(t=>matches(t.title,stream));
  const field = {background:"#0b1b29",color:"#e5f6ff",border:"1px solid #345369",padding:8,borderRadius:6};
  async function queue(){
    setBusy(true);
    try {
      const res=await fetch("/api/tasks",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({title:project.trim(),agent:to==="VA"?"ALYSSA":to,obsidian_path:"Tasks/Relay-"+crypto.randomUUID()+".md",
          frontmatter:{relay_from:from,relay_to:to,relay_text:message.trim()}})});
      if(!res.ok) throw Error();
      setMessage(""); setFilter("All"); setStream("All"); hud.refresh(); setNotice("Queued in Bright OS. Vault delivery requires the watcher.");
    } catch { setNotice("Save unconfirmed. Check the board before retrying."); }
    finally {setBusy(false);}
  }
  return <div style={{position:"relative",zIndex:5,height:"calc(100vh - 92px)",overflowY:"auto",color:"#def3ff"}}>
    <section className="hud-panel" style={{margin:14,padding:18,lineHeight:1.6}}>
      <h2 style={{color:C.cyan}}>AI subscriptions · $300/month · $3,600/year</h2>
      <p>Weekly usage estimates · {usage[2]} · saved on this browser only. Metered costs appear separately below.</p>
      <form style={{display:"flex",gap:14,flexWrap:"wrap"}} onSubmit={e=>{
        e.preventDefault();
        const next=[usage[0],usage[1],new Date().toLocaleString()];
        try {localStorage.setItem("bright.usage.v1",JSON.stringify(next));setUsage(next);setNotice("Usage saved.");}
        catch {setNotice("Browser storage unavailable.");}
      }}>
        {["ChatGPT · $100","Claude · $200"].map((name,i)=><label key={name}>{name} <input required type="number" min="0" max="100" style={{...field,width:72}} value={usage[i]} onChange={e=>setUsage(usage.map((v,j)=>j===i?e.target.value:v))}/>% <progress max={100} value={Number(usage[i])}/></label>)}
        <button style={field}>Save estimates</button>
      </form>
      <h2 style={{marginTop:20,color:C.cyan}}>Shared handoffs</h2>
      <p>Drafts only. No automatic model calls. Keep patient data and credentials out.</p>
      <form style={{display:"grid",gap:8}} onSubmit={e=>{e.preventDefault();void queue();}}>
        <label>From <select style={field} value={from} onChange={e=>setFrom(e.target.value)}>{names.map(x=><option key={x}>{x}</option>)}</select></label>
        <label>To <select style={field} value={to} onChange={e=>setTo(e.target.value)}>{names.map(x=><option key={x}>{x}</option>)}</select></label>
        <input style={field} aria-label="Project" placeholder="Project / task" value={project} maxLength={120} onChange={e=>setProject(e.target.value)}/>
        <textarea style={field} aria-label="Handoff" rows={4} maxLength={6000} placeholder="What changed, evidence or commit, blockers, next step, approval needed" value={message} onChange={e=>setMessage(e.target.value)}/>
        <button style={field} disabled={busy||from===to||!message.trim()||!project.trim()}>{busy?"Saving…":"Queue handoff"}</button>
      </form>
      <p role="status">{notice}</p>
      <div role="group" aria-label="Report stream" style={{display:"flex",flexWrap:"wrap",gap:8,marginBottom:12}}>
        {streams.map(key => <button key={key} type="button" aria-pressed={stream===key}
          onClick={()=>setStream(key)} style={{...field,minHeight:44,cursor:"pointer",borderColor:stream===key?C.cyan:C.dim,color:stream===key?C.cyan:"white",fontWeight:stream===key?700:400}}>
          {key} · {recipientRows.filter(t=>matches(t.title,key)).length}
        </button>)}
      </div>
      <p role="status">{rows.length} recent handoffs · {stream} · {filter}</p>
      <label>Recipient <select style={field} value={filter} onChange={e=>setFilter(e.target.value)}>{["All",...names].map(x=><option key={x}>{x}</option>)}</select></label>
      {!rows.length && <p>No matching handoffs in recent tasks.</p>}
      {rows.map(t=>{
        const body=String(t.frontmatter.relay_text??"");
        const sender=alias(t.frontmatter.relay_from);
        return <details key={t.id} style={{padding:10,borderBottom:"1px solid #345369"}}>
          <summary>{sender} → {alias(t.frontmatter.relay_to)} · {t.title} · {t.status} · {new Date(t.created_at).toLocaleString()}</summary>
          <p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{body}</p>
          <p>{t.obsidian_path} · {t.frontmatter.brightos_synced_at?"Sync marker recorded":"Awaiting sync"}</p>
          <button style={field} onClick={()=>navigator.clipboard.writeText(t.title+"\n"+body).then(()=>setNotice("Copied."),()=>setNotice("Select the text manually."))}>Copy brief</button>
          <button style={field} disabled={!!message||busy} onClick={()=>{setFrom(alias(t.frontmatter.relay_to));setTo(sender);setProject(t.title);setMessage("In reply to "+t.id+"\n");}}>Reply</button>
        </details>;
      })}
    </section>
    <Telemetry hud={hud}/>
  </div>;
}
