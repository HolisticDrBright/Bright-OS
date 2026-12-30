import "dotenv/config";
import { googleConfigured, readGoogle } from "../src/lib/business-google";
import { googleReason } from "../src/lib/google-report-diagnostics";
import { todayPT } from "../src/lib/business-metrics";

async function main() {
  const now = new Date();
  const today = todayPT(now);
  for (const source of ["ga4", "gsc"] as const) {
    if (!googleConfigured(source)) {
      console.warn("[google-check]", source, "configuration");
      process.exitCode = 1;
      continue;
    }
    const date = new Date(today + "T00:00:00Z");
    date.setUTCDate(date.getUTCDate() - (source === "ga4" ? 1 : 3));
    const day = date.toISOString().slice(0, 10);
    try {
      const result = await readGoogle(source, day.slice(0, 7), fetch, now, day);
      console.log("[google-check]", source, "verified", result.through);
    } catch (err) {
      console.warn("[google-check]", source, googleReason(err));
      process.exitCode = 1;
    }
  }
}
void main().catch(() => { console.warn("[google-check] unavailable"); process.exitCode = 1; });
