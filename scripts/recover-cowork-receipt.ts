import "dotenv/config";
import { createAdminClient } from "../src/lib/supabase/admin";
import { ingest, parseReport } from "../src/watcher/cowork";
import { readReceiptFile } from "../src/watcher/cowork-recovery";
import { safeReceiptReason } from "../src/watcher/cowork-diagnostics";

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1 && !(args.length === 2 && args[1] === "--apply"))
    throw Error("format");
  const vault = process.env.OBSIDIAN_VAULT_PATH;
  if (!vault) throw Error("path");
  const raw = await readReceiptFile(vault, args[0]);
  const parsed = parseReport(raw);
  // Local validation only unless explicitly applied. No receipt body or raw error printed.
  if (args.length === 1) {
    console.log("[Cowork recovery] valid receipt metadata and body; no database write");
    return;
  }
  const result = await ingest(createAdminClient(), raw, vault);
  console.log("[Cowork recovery]", result.status, result.executionKey);
}
void main().catch((e: unknown) => {
  console.warn("[Cowork recovery] blocked", safeReceiptReason(e instanceof Error ? e.message : null));
  process.exitCode = 1;
});
