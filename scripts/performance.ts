import "dotenv/config";
import { createAdminClient } from "../src/lib/supabase/admin";
import { sampler } from "../src/lib/performance/collector";

const run = sampler(createAdminClient());
const once = process.argv.includes("--once");
async function check() {
  try {
    const p = await run();
    if (p)
      console.log(
        "[performance]",
        p.checked_at,
        "schedule issues",
        p.schedule_issues,
        "late handoffs",
        p.overdue_relays,
        "added",
        p.imported,
        "rejected",
        p.rejected,
        "GHL",
        p.ghl,
        "Google",
        p.google,
      );
    else console.log("[performance] This five-minute interval already has a receipt.");
    if (once && p && (p.rejected || [p.google, p.ghl].includes("error"))) process.exitCode = 1;
  } catch {
    console.warn("[performance] Check unconfirmed. Review Performance > Watchdog.");
    if (once) process.exitCode = 1;
  } finally {
    if (!once) setTimeout(check, 300000);
  }
}
void check();
