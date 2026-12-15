type Row = { obsidian_path: string | null };
export function isReport(t: Row) {
  return /^Tasks\/Relay-report-/i.test(t.obsidian_path ?? "");
}
export function reportStream(t: Row) {
  if (!isReport(t)) return null;
  return t
    .obsidian_path!.replace(/^Tasks\/Relay-report-/i, "")
    .replace(/-\d{4}-\d{2}-\d{2}.*$|\.md$/i, "")
    .toLowerCase();
}
export const roster = ["Codex", "Cowork", "Alyssa", "Dr. Bright"] as const;
export function role(value: unknown) {
  const key = String(value ?? "")
    .trim()
    .toLowerCase();
  if (["codex", "chatgpt"].includes(key)) return "Codex";
  if (["cowork", "claude"].includes(key)) return "Cowork";
  if (["alyssa", "va", "alyssa · va"].includes(key)) return "Alyssa";
  if (key === "dr. bright") return "Dr. Bright";
  return "";
}
export function relayState(t: Row & { status: string; frontmatter: Record<string, unknown> }) {
  const fm = t.frontmatter ?? {};
  if (isReport(t)) return "Report";
  if (["verified", "shipped"].includes(t.status))
    return fm.relay_reviewed_at ? "Verified by supervisor" : "Closed";
  if (t.status === "failed") return "Blocked";
  if (fm.obsidian_deleted) return "Vault note missing";
  if (fm.relay_result) return "Ready for review";
  if (
    role(fm.relay_ack_by) &&
    role(fm.relay_ack_by) === role(fm.relay_to) &&
    Number.isFinite(Date.parse(String(fm.relay_ack_at)))
  )
    return "Acknowledged";
  return fm.brightos_synced_at ? "Synced · awaiting acknowledgment" : "Awaiting sync";
}
export function staleRelay(
  t: Row & { status: string; frontmatter: Record<string, unknown>; created_at?: string },
  now: number,
) {
  return Boolean(
    t.frontmatter?.relay_to &&
    t.created_at &&
    now - Date.parse(t.created_at) > 86400000 &&
    ["Synced · awaiting acknowledgment", "Awaiting sync"].includes(relayState(t)),
  );
}
