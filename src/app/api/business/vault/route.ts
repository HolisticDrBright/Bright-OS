import { randomUUID } from "node:crypto";
import { getHumanActor } from "@/lib/auth";
import { json, apiError, readJson } from "@/lib/http";
import { writeVaultDoc } from "@/lib/obsidian";
import {monthSchema,manualSchema} from "@/lib/business-metrics";
import { sources, fields, totals, rollup } from "@/components/hud/business";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!await getHumanActor()) return apiError(401, "Operator sign-in required.");
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json"
    || req.headers.get("sec-fetch-site") === "cross-site") return apiError(403, "Use the Business tab.");
  const body = await readJson<{ month?: string; rows?: unknown }>(req);
  const month = body?.month;
  const rows = body?.rows;
  if (!month || !monthSchema.safeParse(month).success || !Array.isArray(rows) || !manualSchema.safeParse({rows}).success) {
    return apiError(400, "Expected a month of aggregate business totals.");
  }
  const report = rollup(rows);
  const usd = (n: number | null) => n === null ? "—" : "$" + (n / 100).toFixed(2);
  const now = new Date().toISOString();
  const root=/(?:^|[\\/])Work[\\/]?$/i.test(process.env.OBSIDIAN_VAULT_PATH??"")?"":"Work/";
  const path = root+"BrightOS/Business "+month.slice(0,4)+"/Monthly/" + month + " " + now.replaceAll(":", "-") + " " + randomUUID().slice(0,8) + ".md";
  const lines = [
    "# Business dashboard · " + month, "", "Manual draft snapshot " + now, "",
    "Reported net collections **" + usd(report.net) + "** across " + report.count + " of 7 sources.",
    "Missing values are unknown. Only sources with both gross and refunds contribute to net.", "",
    "| Source | " + fields.join(" | ") + " | Net | After costs |",
    "|" + "---|".repeat(fields.length + 3),
    ...rows.map((row: string[], i) => {
      const t = totals(row);
      return "| " + [sources[i], ...row.map(v => v || "—"), usd(t.net), usd(t.afterCosts)].join(" | ") + " |";
    }), "", "Attendance sources: Jane for in-person visits and Practice Better for virtual visits.", "",
  ];
  try {
    if (await writeVaultDoc(path, lines.join("\n"))) return json({path});
  } catch {
    return apiError(503, "Check Bright OS vault folder permissions.");
  }
  return apiError(503, "No vault configured on this Bright OS server.");
}
