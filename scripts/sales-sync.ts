import "dotenv/config";
import { createAdminClient } from "../src/lib/supabase/admin";
import { collect } from "../src/lib/sales/store";

// Deliberately independent of the Obsidian watcher. Never writes vault files.
const db = createAdminClient();
async function run() {
  try {
    const result = await collect(db);
    console.log(
      "[sales]",
      new Date().toISOString(),
      Object.entries(result)
        .map(([key, status]) => key + "=" + status)
        .join(" "),
    );
    if (process.argv.includes("--once") && Object.values(result).some((v) => v !== "checked"))
      process.exitCode = 1;
  } catch {
    console.warn("[sales] Update unconfirmed. Check Sales > System health.");
    process.exitCode = 1;
  } finally {
    if (!process.argv.includes("--once")) setTimeout(run, 30 * 60 * 1000);
  }
}
void run();
