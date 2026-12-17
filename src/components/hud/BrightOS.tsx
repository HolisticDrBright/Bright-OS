"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { HudDataProvider, useHud } from "./data";
import { Boot, Particles, Stamp } from "./chrome";
import { C, F, chime, isoWeekLabel } from "./theme";
import { deriveDecisions, deriveFleet } from "./derive";
import Intelligence from "./Intelligence";
import Executive from "./Executive";
import Performance from "./Performance";
import MarketingStudio from "./MarketingStudio";
import { heartbeat } from "@/lib/performance/insights";
import Sales from "./Sales";
import Control from "./Control";
import CommandView from "./CommandView";
import BoardView from "./BoardView";
import BrandsView from "./BrandsView";
import BusinessView from "./BusinessView";
import AnalyticsView from "./AnalyticsView";
import MemoryView from "./MemoryView";
import MobileView from "./MobileView";
import AgentDrawer from "./AgentDrawer";

import { Knowledge, usePrivate, type Resource } from "./Workflow";
import { Planning } from "./Planning";
import type { Draft, PlanningData } from "@/lib/planning";
import "./workflow.css";

const TABS = [
  ["executive", "EXECUTIVE"], ["intelligence","REVENUE"], ["mobile","APPROVALS"], ["performance","PERFORMANCE"], ["marketing","CAMPAIGN STUDIO"], ["business","BUSINESS"], ["sales","SALES"], ["pipeline","PIPELINE"],
  ["board","BOARD"], ["analytics","HANDOFFS & COSTS"], ["control","AUTOMATIONS"],
  ["knowledge","KNOWLEDGE"], ["advisory","ADVISORY"], ["brands","BRANDS"], ["command","COMMAND"], ["memory","MEMORY"]
] as const;
export type Tab=(typeof TABS)[number][0];

export default function BrightOS() {
  return (
    <HudDataProvider>
      <Shell />
    </HudDataProvider>
  );
}

function Shell() {
  const hud = useHud();
  const [booted, setBooted] = useState(false);
  const [tab, setTab] = useState<Tab>("executive");
  const store = usePrivate<PlanningData>("/api/planning");
  const [draft,seed]=useState<Draft>();
  useEffect(()=>{
    function navigate(){
      const ref=location.hash.slice(1);
      const next=TABS.find(([k])=>k===ref)?.[0]??"executive";
      setTab(next);
      if(next!=="analytics")seed(undefined);
    }
    navigate();
    window.addEventListener("hashchange",navigate);
    return ()=>window.removeEventListener("hashchange",navigate);
  },[]);
  useEffect(()=>{
    const refresh=()=>{if(!document.hidden)store.reload()};
    const timer=setInterval(refresh,60000);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",refresh)};
  },[store.reload]);
  const [sound, setSound] = useState(false);
  const [stamp, setStamp] = useState<{ text: string; color: string } | null>(null);
  const [selAgent, setSelAgent] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setBooted(true), 1600);
    return () => clearTimeout(t);
  }, []);

  const showStamp = useCallback((text: string, color: string = C.green) => {
    setStamp({ text, color });
    setTimeout(() => setStamp(null), 1100);
  }, []);

  const fleet = useMemo(
    () => deriveFleet(hud.agents, hud.tasks, hud.metrics, hud.memory),
    [hud.agents, hud.tasks, hud.metrics, hud.memory],
  );
  const decisions = useMemo(() => deriveDecisions(hud.decisions, hud.agents), [hud.decisions, hud.agents]);

  const pendingCount = decisions.filter((d) => d.status === "pending").length;

  const alerts = hud.events.filter((e) => e.severity === "alert").length;
  const ops=hud.operations;
  const issues=ops?ops.alerts+Number(Boolean(ops.inbox))+Number(ops.pending>0)+Number(Boolean(ops.outreach?.optouts)):0;
  const status=!hud.loaded?"CHECKING":hud.metrics?.cost_breaker?.tripped?"COST PAUSE":
    hud.coreError||!ops||!ops.active||ops.outreach===null||!hud.metrics?"DATA GAP":issues?"ATTENTION":
    heartbeat(ops.watchdog?.checked_at,Date.now())!=="Reporting"||ops.watchdog?.rejected||ops.watchdog?.brief_ok===false||ops.watchdog?.schedule_issues||ops.watchdog?.ghl==="error"||ops.watchdog?.google==="error"||ops.unverified||ops.inventoryStale||!ops.sales||ops.sales.gaps||ops.sales.relay!=="Recent heartbeat"?"UNVERIFIED":"CHECKED";
  const led=status==="CHECKED"?C.green:status==="COST PAUSE"?C.red:C.gold;
  const burn=hud.metrics?.measured_today? "$"+hud.metrics.burn_today_usd.toFixed(2):"—";
  const work=hud.tasks.filter(t=>!["verified","shipped"].includes(t.status));
  const goTab = (k: Tab) => {
    location.hash=k;
    setTab(k);
    chime(sound, 520, 0.12);
  };

  const delegate=(d:Draft)=>{seed(d);goTab("analytics")};
  const ctx = { delegate,store,hud, fleet, decisions, pendingCount, sound, showStamp, setSelAgent, goTab };

  return (
    <div style={{ minHeight: "100vh", background: C.bg, color: C.body, fontFamily: F.inter, fontSize: 13, position: "relative", overflow: "hidden" }}>
      <Particles />
      {!booted && <Boot onSkip={() => setBooted(true)} />}

      {/* ============ TOP HUD BAR ============ */}
      <div className="os-top" style={{ position: "relative", zIndex: 10, display: "flex", alignItems: "center", overflowX:"auto", whiteSpace:"nowrap",gap: 20, height: 56, padding: "0 18px", borderBottom: "1px solid rgba(0,212,255,.18)", background: C.panel, backdropFilter: "blur(16px)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexShrink:0 }}>
          <div style={{ fontFamily: F.orbitron, fontWeight: 900, fontSize: 17, color: C.arc, letterSpacing: ".14em", textShadow: "0 0 18px rgba(0,212,255,.7)" }}>
            BRIGHT<span style={{ color: C.cyan }}>OS</span>
          </div>
          <div style={{ fontFamily: F.mono, fontSize: 11, color: C.dim }}>{isoWeekLabel()}</div>
          <button style={{color:led,fontFamily:F.mono,fontSize:11,cursor:"pointer"}} onClick={()=>goTab("control")}>● {status}</button>
        </div>
        <div style={{flex:"1 0 auto",display:"flex",justifyContent:"center",gap:18,fontFamily:F.mono,fontSize:11}}>
          <button onClick={()=>goTab("board")}>OPEN {hud.loaded&&!hud.coreError?work.length:"—"}</button>
          <button onClick={()=>goTab("control")} style={{color:issues?C.gold:C.arc}}>AUTOMATION ALERTS {ops?.alerts??"—"}</button>
          <button onClick={()=>goTab("analytics")}>SYNC DELAYS {ops?.pending??"—"}</button>
          <button onClick={()=>goTab("pipeline")} style={{color:ops?.inbox?C.gold:C.arc}}>{ops?.inbox??(ops?"INBOX CHECKED":"INBOX —")}</button>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:14,justifyContent:"flex-end"}}>
          <div style={{fontFamily:F.mono,fontSize:11,color:C.gold}}>API TODAY {burn}</div>
          <div onClick={() => goTab("command")} style={{ position: "relative", cursor: "pointer", fontSize: 15, lineHeight: 1 }} title="Alerts">
            <span style={{ color: C.arc }}>◬</span>
            {alerts > 0 && (
              <div style={{ position: "absolute", top: -6, right: -9, minWidth: 15, height: 15, borderRadius: 8, background: C.red, color: "#fff", fontFamily: F.mono, fontSize: 9, fontWeight: 600, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 0 8px rgba(255,77,109,.8)" }}>
                {alerts}
              </div>
            )}
          </div>
          <div
            onClick={() => {
              const on = !sound;
              setSound(on);
              if (on) chime(true, 880, 0.2);
            }}
            style={{ cursor: "pointer", padding: "4px 9px", border: `1px solid ${sound ? "rgba(61,245,166,.5)" : "rgba(94,122,147,.4)"}`, borderRadius: 5, fontFamily: F.rajdhani, fontWeight: 700, fontSize: 10, letterSpacing: ".14em", color: sound ? C.green : C.dim }}
            title="Sound toggle"
          >
            {sound ? "♪ SOUND ON" : "♪ MUTED"}
          </div>
          <a href="/api/auth/logout" onClick={(e) => { e.preventDefault(); void fetch("/api/auth/logout", { method: "POST" }).then(() => window.location.assign("/login")); }} style={{ cursor: "pointer", padding: "4px 9px", border: "1px solid rgba(94,122,147,.4)", borderRadius: 5, fontFamily: F.rajdhani, fontWeight: 700, fontSize: 10, letterSpacing: ".14em", color: C.dim }} className="hover-red">
            ⏻
          </a>
        </div>
      </div>

      {/* tab strip */}
      <div className="os-tabs" style={{ position: "relative", zIndex: 10, display: "flex", gap: 4, overflowX:"auto", padding: "0 18px", height: 36, alignItems: "stretch", borderBottom: "1px solid rgba(0,212,255,.12)", background: "rgba(8,16,28,.6)", backdropFilter: "blur(16px)" }}>
        <select aria-label="Navigate Bright OS" value={tab} onChange={e=>goTab(e.target.value as Tab)}>
          {TABS.map(([k,label])=><option key={k} value={k}>{label}</option>)}
        </select>
        <button className="os-review" onClick={()=>goTab("mobile")}>Approvals · {hud.coreError?"—":hud.decisions.length}</button>
        {TABS.map(([k, label]) => (
          <button type="button" aria-pressed={tab===k}
            key={k}
            onClick={() => goTab(k)}
            className="hover-arc"
            style={{
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              padding: "0 16px",
              fontFamily: F.rajdhani,
              fontWeight: 700,
              fontSize: 12,
              letterSpacing: ".13em",whiteSpace:"nowrap",
              color: tab === k ? C.cyan : C.dim,
              borderBottom: `2px solid ${tab === k ? C.cyan : "transparent"}`,
              textShadow: tab === k ? "0 0 12px rgba(0,212,255,.8)" : "none",
            }}
          >
            {label}{k==="mobile"&&hud.decisions.length?" · "+hud.decisions.length:""}
          </button>
        ))}
        <div style={{ flex: 1 }} />
        <div style={{ display: "flex", alignItems: "center", fontFamily: F.mono, fontSize: 10, color: C.dim }}>
          DR. BRANDON BRIGHT · SUPERVISOR
        </div>
      </div>

      {/* views */}
      {booted && (
        <>
          {tab === "command" && <CommandView {...ctx} />}
          {tab === "executive" && <Executive {...ctx} />}
          {tab === "control" && <Control {...ctx} />}
          {tab === "board" && <BoardView {...ctx} />}
          {tab === "brands" && <BrandsView hud={hud} />}
          {tab === "intelligence" && <Intelligence />}
          {tab === "business" && <BusinessView />}
          {tab === "performance" && <Performance {...ctx} />}
          {tab === "marketing" && <MarketingStudio {...ctx} />}
          {tab === "sales" && <Sales {...ctx} />}
          {tab === "analytics" && <AnalyticsView hud={hud} draft={draft} />}
          {tab === "memory" && <MemoryView hud={hud} showStamp={showStamp} sound={sound} />}
          {tab==="knowledge" && <Knowledge {...ctx}/>}
          {(tab==="pipeline"||tab==="advisory") && <Planning key={tab} page={tab} {...ctx}/>}
          {tab === "mobile" && <MobileView {...ctx} />}
        </>
      )}

      {selAgent && (
        <AgentDrawer agent={fleet.find((a) => a.id === selAgent) ?? null} hud={hud} onClose={() => setSelAgent(null)} />
      )}
      {stamp && <Stamp text={stamp.text} color={stamp.color} />}
    </div>
  );
}

export interface ViewCtx {
  store:Resource;
  delegate:(d:Draft)=>void;
  hud: ReturnType<typeof useHud>;
  fleet: ReturnType<typeof deriveFleet>;
  decisions: ReturnType<typeof deriveDecisions>;
  pendingCount: number;
  sound: boolean;
  showStamp: (text: string, color?: string) => void;
  setSelAgent: (id: string | null) => void;
  goTab: (t: Tab) => void;
}
