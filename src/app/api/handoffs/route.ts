import type { NextRequest } from "next/server";
import { z } from "zod";
import { getActor } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, json, readJson } from "@/lib/http";
import { isReport, role, roster } from "@/lib/relay";
import { canTransition, checkVerifiedGate } from "@/lib/transitions";
import type { TaskRow, TaskStatus } from "@/types/db";

const brief = z
  .object({
    requestId: z.uuid(),
    title: z.string().trim().min(1).max(120),
    to: z.enum(roster),
    body: z.string().trim().min(1).max(6000),
    criteria: z.string().trim().min(1).max(500),
    due: z.iso.datetime().nullable(),
    brand: z.uuid().nullable(),
    parent: z.uuid().nullable(),
  })
  .strict();
const event = z
  .object({
    id: z.uuid(),
    version: z.iso.datetime({ offset: true }),
    action: z.enum(["acknowledge", "result", "verify", "return"]),
    note: z.string().trim().max(1000).optional(),
  })
  .strict();
const safe = (req: NextRequest) =>
  req.headers.get("content-type")?.split(";")[0] === "application/json" &&
  req.headers.get("sec-fetch-site") === "same-origin";

export async function POST(req: NextRequest) {
  const actor = await getActor(req);
  if (!actor) return apiError(401, "Sign in required.");
  if (actor.type === "human" && !safe(req)) return apiError(403, "Same origin required.");
  const parsed = brief.safeParse(await readJson(req));
  if (!parsed.success) return apiError(400, "Check handoff fields.");
  const b = parsed.data;
  const from = actor.type === "human" ? "Dr. Bright" : role(actor.agentName);
  if (!from || from === b.to) return apiError(400, "Choose another recipient.");
  const db = createAdminClient();
  const { data: people, error } = await db.from("agents").select("id,name");
  const matches = people?.filter((x) => role(x.name) === b.to);
  if (error || matches?.length !== 1) return apiError(409, "Recipient is unavailable or ambiguous.");
  if (b.parent) {
    const { data } = await db
      .from("tasks")
      .select("id,brand_id,frontmatter")
      .eq("id", b.parent)
      .maybeSingle();
    if (data?.brand_id && data.brand_id !== b.brand)
      return apiError(409, "Keep linked work in the original business.");
    if (!data?.frontmatter?.relay_to) return apiError(409, "Original relay unavailable.");
  }
  const { data, error: failed } = await db
    .from("tasks")
    .insert({
      title: b.title,
      agent_id: matches[0].id,
      brand_id: b.brand,
      due_at: b.due,
      status: "assigned",
      source: "chat",
      obsidian_path: "Tasks/Relay-" + b.requestId + ".md",
      frontmatter: {
        relay_from: from,
        relay_to: b.to,
        relay_text: b.body,
        relay_criteria: b.criteria,
        ...(b.parent ? { relay_parent: b.parent } : {}),
      },
    })
    .select("id")
    .single();
  if (failed?.code === "23505") return apiError(409, "Already queued. Refresh to view the original.");
  return failed || !data
    ? apiError(503, "Handoff unconfirmed. Check before retrying.")
    : json({ id: data.id }, 201);
}

export async function PATCH(req: NextRequest) {
  const actor = await getActor(req);
  if (!actor) return apiError(401, "Sign in required.");
  if (actor.type === "human" && !safe(req)) return apiError(403, "Same origin required.");
  const parsed = event.safeParse(await readJson(req));
  if (!parsed.success) return apiError(400, "Check action and evidence.");
  const { id, version, action, note } = parsed.data;
  const db = createAdminClient();
  const { data, error } = await db.from("tasks").select("*").eq("id", id).maybeSingle();
  const task = data as TaskRow;
  if (error || !task || isReport(task) || !role(task.frontmatter?.relay_to))
    return apiError(404, "No actionable handoff.");
  if (version !== task.updated_at || ["verified", "shipped"].includes(task.status))
    return apiError(409, "Refresh this handoff.");
  const who = actor.type === "human" ? "Dr. Bright" : role(actor.agentName);
  const recipient = role(task.frontmatter.relay_to);
  if (action === "verify" || action === "return") {
    if (actor.type !== "human") return apiError(403, "Supervisor required.");
  } else if (who !== recipient) return apiError(403, "Only the recipient can acknowledge or report work.");
  const now = new Date().toISOString();
  const fm: Record<string, unknown> = { ...task.frontmatter };
  let status: TaskStatus = task.status;
  if (action === "acknowledge") {
    if (fm.relay_ack_at) return apiError(409, "Already acknowledged.");
    fm.relay_ack_at = now;
    fm.relay_ack_by = who;
    fm.relay_ack_source = "app";
    if (status === "assigned") status = "in_progress";
  } else {
    if (!note) return apiError(400, "Include evidence or a reason.");
    if (!fm.relay_ack_at || role(fm.relay_ack_by) !== recipient)
      return apiError(409, "Awaiting acknowledgment.");
    if (action === "result") {
      if (fm.relay_result) return apiError(409, "Result already recorded.");
      fm.relay_result = note;
      fm.relay_result_at = now;
      if (status === "in_progress") status = "awaiting_approval";
    } else {
      if (!fm.relay_result) return apiError(409, "Evidence required before review.");
      if (action === "return") {
        fm.relay_feedback = note;
        fm.relay_previous_result = fm.relay_result;
        delete fm.relay_result;
        delete fm.relay_result_at;
        if (status === "awaiting_approval") status = "in_progress";
      } else {
        status = "verified";
        const gate = await checkVerifiedGate(db, id);
        if (!gate.ok) return apiError(422, gate.reason);
        fm.relay_reviewed_at = now;
        fm.relay_verification = note;
      }
    }
  }
  if (!canTransition(task.status, status, actor.type).ok)
    return apiError(422, "Start work on the board before review.");
  // Force a new writeback even if the last one was within the clock tolerance.
  delete fm.brightos_synced_at;
  const saved = await db
    .from("tasks")
    .update({ status, frontmatter: fm })
    .eq("id", id)
    .eq("updated_at", version)
    .select("id")
    .maybeSingle();
  return saved.error || !saved.data
    ? apiError(409, "Concurrent change. Refresh before retrying.")
    : json({ ok: true });
}
