"use client";
import { useState } from "react";
import { campaignChannels, campaignLink, destinations, formats } from "@/lib/performance/campaign-links";
import type { Unit } from "@/lib/performance/model";

export function CampaignLinks({ unit, day }: { unit: Unit; day: string }) {
  const [destination, setDestination] = useState(0);
  const [channel, setChannel] = useState("instagram");
  const [format, setFormat] = useState("reel");
  const [serial, setSerial] = useState("1");
  const [message, setMessage] = useState("");
  if (!Object.hasOwn(destinations, unit)) return null;
  const choices = destinations[unit as keyof typeof destinations];
  const url = campaignLink(unit, destination, channel, format, day, Number(serial));
  const change = (action: () => void) => { action(); setMessage(""); };
  return (
    <section className="ex-hero">
      <h2>Campaign links</h2>
      <div className="filters">
        <label>Public destination
          <select value={destination} onChange={(e) => change(() => setDestination(Number(e.target.value)))}>
            {choices.map((item, i) => <option key={item.url} value={i}>{item.label}</option>)}
          </select>
        </label>
        <label>Channel
          <select value={channel} onChange={(e) => change(() => setChannel(e.target.value))}>
            {Object.keys(campaignChannels).map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
        <label>Format
          <select value={format} onChange={(e) => change(() => setFormat(e.target.value))}>
            {formats.map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
        <label>Campaign number
          <input type="number" min={1} max={999} step={1} value={serial}
            onChange={(e) => change(() => setSerial(e.target.value))} />
        </label>
      </div>
      <label>Tracking link
        <input aria-label="Tracking link" value={url ?? ""} readOnly style={{ width: "100%" }}
          onFocus={(e) => e.currentTarget.select()} />
      </label>
      <button disabled={!url} onClick={async () => {
        if (!url) return;
        try { await navigator.clipboard.writeText(url); setMessage("Copied"); }
        catch { setMessage("Select the link and copy it manually."); }
      }}>Copy link</button>
      <span role="status">{message || (!url ? "Enter a campaign number from 1 to 999." : "")}</span>
      <p>Use the same number for related assets on the same day. Links are for public marketing only. Never attach tracking parameters to patient records, clinical forms or booking confirmation pages.</p>
    </section>
  );
}
