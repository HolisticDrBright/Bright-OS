import { redirect } from "next/navigation";
import Link from "next/link";
import { getHumanActor } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { chooseGrowthSnapshot, GROWTH_PREFIX } from "@/lib/website-growth";

export const dynamic = "force-dynamic";
const slugs = ["article", "article-refresh", "seo", "clinical", "visibility", "media-pitches"];
const fmt = (v: number | null | undefined, suffix = "") => v == null ? "Not verified" : v.toLocaleString("en-US", { maximumFractionDigits: 2 }) + suffix;
const time = (v: string | null | undefined) => v ? new Date(v).toLocaleString("en-US", { timeZone: "America/Los_Angeles", dateStyle: "medium", timeStyle: "short" }) : "Not recorded";

export default async function GrowthPage() {
  // Explicit human authorization before using the server-only admin client; middleware is defense in depth.
  if (!await getHumanActor()) redirect("/login");
  const db = createAdminClient();
  const [manual, weekly, schedules, receipts] = await Promise.all([
    db.from("bright_manual_reports").select("ran_at,report").like("report", GROWTH_PREFIX + "%").eq("outcome", "completed").order("ran_at", { ascending: false }).limit(10),
    db.from("bright_runs").select("ran_at,report").eq("slug", "seo").eq("outcome", "completed").like("report", GROWTH_PREFIX + "%").order("ran_at", { ascending: false }).limit(10),
    db.from("bright_schedules").select("slug,title,cadence,paused,checked_at").in("slug", slugs),
    db.from("bright_runs").select("slug,ran_at,outcome").in("slug", slugs).order("ran_at", { ascending: false }).limit(150)
  ]);
  const dataError = manual.error || weekly.error;
  const entry = dataError ? null : chooseGrowthSnapshot([...(manual.data ?? []), ...(weekly.data ?? [])]);
  const m = entry?.snapshot;
  const cards: [string, string][] = [
    ["Google clicks", fmt(m?.gscClicks)], ["Google impressions", fmt(m?.gscImpressions)],
    ["Google CTR", m && m.gscClicks != null && m.gscImpressions ? fmt(100 * m.gscClicks / m.gscImpressions, "%") : "Not verified"],
    ["Average Google position", fmt(m?.gscAveragePosition)], ["All sessions", fmt(m?.sessions)],
    ["Organic sessions", fmt(m?.organicSessions)], ["Organic engagement", fmt(m?.organicEngagementPct, "%")],
    ["AI assistant sessions", fmt(m?.aiSessions)], ["GBP campaign sessions", fmt(m?.gbpSessions)],
    ["Appointment page views (intent)", fmt(m?.appointmentViews)], ["Booking button events (intent)", fmt(m?.bookingClicks)],
    ["Contact events (unverified lead)", fmt(m?.contactEvents)], ["Confirmed bookings", fmt(m?.confirmedBookings)],
    ["Qualified employer inquiries", fmt(m?.employerInquiries)], ["Affiliate conversions", fmt(m?.affiliateConversions)],
    ["Organic keywords tracked", fmt(m?.organicKeywords)], ["Maps keywords tracked", fmt(m?.mapsKeywords)],
    ["AI prompts tracked", fmt(m?.aiPrompts)], ["Maps keywords with scheduled results", fmt(m?.mapsCompletedKeywords)],
    ["Acupuncture baseline: office rank", fmt(m?.mapsBaselineCenter)], ["Acupuncture baseline: points found / 9", fmt(m?.mapsBaselineFound)],
    ["New series posts published", fmt(m?.publishedPosts)], ["New series posts scheduled", fmt(m?.scheduledPosts)],
    ["Existing articles refreshed (verified)", fmt(m?.refreshedPosts)]
  ];
  const panel = { padding: 16, background: "#102438", border: "1px solid #345369", borderRadius: 8 };
  return <main style={{ padding: "24px 16px", maxWidth: 1200, margin: "auto", color: "#def3ff", minHeight: "100vh" }}>
    <Link href="/" style={{ color: "#8fd8ff" }}>← Bright OS</Link>
    <h1 style={{ fontSize: 28, marginTop: 16 }}>Website growth scorecard</h1>
    <p>Private aggregate reporting only. No patient records, tracking payloads, credentials or raw reports displayed.</p>
    {dataError ? <p role="alert">Metrics unavailable. No totals inferred.</p> : entry ? <p>Search and analytics period: {m?.start} through {m?.end}. Snapshot saved {time(entry.ranAt)} Pacific ({m?.source}). Tracker and publishing status may be point-in-time. Refresh counts are only shown when verified.</p> : <p>No valid structured metrics receipt yet. Await the next verified report.</p>}
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(205px,1fr))", gap: 12, marginTop: 16 }}>
      {cards.map(([label, value]) => <section key={label} style={panel}><p>{label}</p><strong style={{ fontSize: 24, color: "#b0efd3" }}>{value}</strong></section>)}
    </div>
    <p style={{ marginTop: 16 }}>Booking and contact events are not confirmed appointments. Unknown figures remain unverified; snapshots are not live analytics.</p>
    <h2 style={{ fontSize: 20, marginTop: 24 }}>Growth workflow receipts</h2>
    {schedules.error || receipts.error ? <p role="alert">Workflow records unavailable.</p> : <div style={{ display: "grid", gap: 8, marginTop: 12 }}>
      {(schedules.data ?? []).map(s => { const latest = (receipts.data ?? []).find(r => r.slug === s.slug); return <section key={s.slug} style={panel}>
        <strong>{s.title}</strong><p>{s.cadence} · {s.paused ? "Paused" : "Configured"} · schedule checked {time(s.checked_at)}</p>
        <p>Latest recorded receipt: {latest ? latest.outcome + " · " + time(latest.ran_at) : "No receipt in retrieved records"}</p>
      </section>; })}
    </div>}
    <p style={{ marginTop: 16 }}>Refresh this page to read the latest recorded metrics. A configured schedule does not prove successful execution.</p>
  </main>;
}
