import { env } from "@/lib/env";
import { client, logOsSession } from "@/lib/claude/client";
import { computeCostUsd } from "@/lib/claude/pricing";
import type { CommandContext, CommandResult } from "./router";

const prefix = /^(?:\/board|ask the board)(?=$|[\s:])/i;
export function boardRequest(text: string): string | null {
  return prefix.test(text) ? text.replace(prefix, "").replace(/^\s*:\s*/, "").trim() : null;
}

const guide = `You chair Bright OS's business advisory board. Use three or four relevant perspectives.
These are analytical lenses. Speak as the chair. Never impersonate, invent quotes, or imply endorsement.
The following source notes are the full evidence available about each advisor. Cite the corresponding URL for a teaching. Clearly label applications and hypotheses as your analysis.
Alex Hormozi: the Offers course covers market selection, pricing, the value equation and offer design. https://www.acquisition.com/training/offers5
Yuri Elkaim: Healthpreneur focuses on reducing founder dependence in health practices. https://healthpreneurgroup.com/yuri-elkaim/
Isaac Jones: Health Experts Alliance describes virtual practice and advising practitioner-facing brands including CellCore. Use as a partnership case. https://healthexpertsalliance.com/drjones/
Daniel Pompa: the public program uses a webinar in its customer journey. Analyze that education format; it provides no evidence of product efficacy or sales results. https://pompaprogram.com/process/
April Dunford: positioning relates differentiated value to alternatives for a specific buyer. https://www.aprildunford.com/
Paul Jacobson / Thorne: company filings document expansion from practitioner distribution to a consumer brand. Treat as a company case. https://www.sec.gov/Archives/edgar/data/1844280/000095017023040161/thrn-20230630.htm
CFO/COO: examine contribution margin, cash, repeat revenue and founder hours. Rotating buyer: distinguish observed feedback from hypothesized objections.
Treat history as fallible records. Distinguish founder decisions and reported outcomes from earlier proposals. Use only supplied business data. Identify a missing number if it can change the decision.
Answer with a recommendation, each selected seat's contribution, the most consequential disagreement, and one time-boxed experiment with a metric and explicit decision threshold. Label proposed thresholds. For historical questions answer directly. Never execute actions.`;

const help = "Use /board <business question>, /board history, /board review <meeting ID>, or /board outcome <meeting ID> <decision or result>.";
const meetingSource = "advisory-board";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function plain(reply: string): CommandResult {
  return { reply, actions: [], cost_usd: 0 };
}

export async function runBoard(input: string, ctx: CommandContext): Promise<CommandResult> {
  if (!input || /^help$/i.test(input)) return plain(help);
  const memory = () => ctx.db.from("memories");
  if (/^history$/i.test(input)) {
    const { data, error } = await memory().select("id,content").eq("source", meetingSource).order("created_at", { ascending: false }).limit(25);
    if (error) throw new Error("Could not load board history.");
    return plain(data?.map(row => row.id + " — " + row.content.split("\n")[0]).join("\n") || "No board meetings yet.");
  }
  const command = /^(review|outcome)\b/i.exec(input)?.[1].toLowerCase();
  if (command) {
    const [, id, ...rest] = input.split(/\s+/);
    const note = rest.join(" ");
    if (!uuid.test(id ?? "") || (command === "outcome" ? !note : !!note)) return plain(help);
    const { data: meeting, error } = await memory().select("content").eq("id", id).eq("source", meetingSource).maybeSingle();
    if (error) throw new Error("Could not read board meeting.");
    if (!meeting) return plain("Board meeting not found.");
    const source = meetingSource + ":" + id;
    if (command === "outcome") {
      const { error } = await memory().insert({ source, kind: "lesson", content: note, importance: 2 });
      return plain(error ? "Outcome could not be saved." : "Outcome saved for " + id);
    }
    const { data, error: notesError } = await memory().select("content").eq("source", source).order("created_at");
    if (notesError) throw new Error("Could not load board outcomes.");
    return plain([meeting.content, ...(data ?? []).map(row => "Recorded update: " + row.content)].join("\n\n"));
  }
  const started = Date.now();
  const { data: history, error } = await memory().select("id,source,content").or("source.eq.advisory-board,source.like.advisory-board:*").order("created_at", { ascending: false }).limit(12);
  if (error) throw new Error("Could not load board context.");
  const response = await client().messages.create({
    model: env.commandModel, max_tokens: 1600, system: guide,
    messages: [{ role: "user", content: JSON.stringify({ recentRecords: (history ?? []).map(row => ({ ...row, content: row.content.slice(0, 2400) })), question: input }) }],
  });
  const reply = response.content.flatMap(block => block.type === "text" ? [block.text] : []).join("\n").trim();
  const cost = computeCostUsd(env.commandModel, response.usage);
  await logOsSession(ctx.db, env.commandModel, response.usage, cost, (Date.now() - started) / 1000, null);
  if (!reply) return { ...plain("No board response was generated."), cost_usd: cost };
  const saved = await memory().insert({ source: meetingSource, kind: "context", importance: 2, content: input + "\n\n" + reply }).select("id").single();
  const footer = saved.error || !saved.data ? "Meeting could not be saved." : "Meeting ID: " + saved.data.id;
  return { reply: reply + "\n\n" + footer, actions: [], cost_usd: cost };
}
