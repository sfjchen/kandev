/**
 * Hides agent steps from the chat transcript by the "Agent steps" setting. "hide_successful" drops thinking and
 * every tool call that is not a failure, including ones still running, since most finish clean. "hide_all"
 * (replies only, the default) drops every step, running or finished, including subagent runs and context
 * compaction notes. Both keep a tool call waiting on a person's approval, rich output and a jump target. Agent
 * text right before a hidden step is dropped, except a finished turn's last text, which is its answer. The running
 * turn's trailing text waits until the turn ends or something visible follows it, so interim text never shows
 * and then disappears. A chat read as a timeline carries its steps as activity groups the server summed up, which
 * follow the same rules as 1 step each.
 */
import { useMemo } from "react";
import { useDockviewStore } from "@/lib/state/dockview-store";
import { useToolSteps, type ToolSteps } from "@/components/theme/appearance";
import type { Message, MessageType } from "@/lib/types/http";
import type { GroupRow, SessionTimelineState } from "@/lib/types/session-timeline";
import { normalizeToolCallStatus } from "@/lib/utils/tool-call-status";
import { parsePermission } from "./messages/use-permission-handlers";
import { isContextCompactionMessage, isRichOutputMessage, isSubagentMessage } from "./types";

export type ToolStepsView = { mode: ToolSteps; keep: string | null; activeTurnId: string | null };

type StepMetadata = { status?: string; tool_call_id?: string; parent_tool_call_id?: string };

const STEP_TYPES: ReadonlySet<MessageType> = new Set([
  "thinking",
  "tool_call",
  "tool_edit",
  "tool_read",
  "tool_execute",
  "tool_search",
]);

/**
 * Reports whether a message is the agent's prose rather than a step or a system message.
 */
function isAgentText(m: Message): boolean {
  return m.author_type === "agent" && (m.type === "message" || m.type === "content");
}

/**
 * Reports whether the setting hides a step. Thinking is always hidden. A call waiting on approval always shows.
 * "hide_all" hides every other step. "hide_successful" keeps subagents, compaction notes, failures and
 * cancellations, and hides the rest, running calls included, so a clean call never shows only to vanish.
 */
function hidesStep(m: Message, mode: ToolSteps, awaiting: ReadonlySet<string>): boolean {
  if (!STEP_TYPES.has(m.type) || isRichOutputMessage(m)) return false;
  if (m.type === "thinking") return true;
  const meta = m.metadata as StepMetadata | undefined;
  if (meta?.tool_call_id && awaiting.has(meta.tool_call_id)) return false;
  if (mode === "hide_all") return true;
  if (isSubagentMessage(m) || isContextCompactionMessage(m)) return false;
  const status = normalizeToolCallStatus(meta?.status);
  return status !== "error" && status !== "cancelled";
}

/**
 * Returns the tool calls waiting on a person's approval, judged by each call's newest permission request, plus the
 * subagent runs holding them, since a hidden subagent would hide its child's approval controls.
 */
function awaitedToolCallIds(sessionMessages: Message[]): Set<string> {
  const latest = new Map<string, Message>();
  for (const m of sessionMessages) {
    const id = (m.metadata as StepMetadata | undefined)?.tool_call_id;
    if (m.type === "permission_request" && id) latest.set(id, m);
  }
  const ids = new Set(
    [...latest].filter(([, m]) => parsePermission(m).isPermissionPending).map(([id]) => id),
  );
  for (const m of [...sessionMessages].reverse()) {
    const meta = m.metadata as StepMetadata | undefined;
    if (meta?.tool_call_id && meta.parent_tool_call_id && ids.has(meta.tool_call_id))
      ids.add(meta.parent_tool_call_id);
  }
  return ids;
}

/**
 * Returns the ids of the messages the setting hides. `sessionMessages` holds the session's permission requests, which
 * mark the tool calls waiting on a person.
 */
function hiddenIds(
  messages: Message[],
  { mode, keep, activeTurnId }: ToolStepsView,
  sessionMessages: Message[],
): Set<string> {
  const awaiting = awaitedToolCallIds(sessionMessages);
  const hidden = new Set(
    messages.filter((m) => m.id !== keep && hidesStep(m, mode, awaiting)).map((m) => m.id),
  );
  const lastText = new Map<string, string>();
  for (const m of messages) if (m.turn_id && isAgentText(m)) lastText.set(m.turn_id, m.id);
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m.turn_id || m.id === keep || !isAgentText(m)) continue;
    const active = m.turn_id === activeTurnId;
    if (!active && lastText.get(m.turn_id) === m.id) continue;
    const next = messages.slice(i + 1).find((n) => n.turn_id === m.turn_id);
    if (next ? hidden.has(next.id) : active) hidden.add(m.id);
  }
  return hidden;
}

/**
 * Returns the messages the chat shows under the setting. "all" returns the same array.
 */
export function filterToolSteps(
  messages: Message[],
  view: ToolStepsView,
  sessionMessages: Message[] = messages,
): Message[] {
  if (view.mode === "all") return messages;
  const hidden = hiddenIds(messages, view, sessionMessages);
  return hidden.size ? messages.filter((m) => !hidden.has(m.id)) : messages;
}

/**
 * Stands in for an activity group as 1 tool call with the group's outcome, so the message rules apply to it.
 */
function groupStep(row: GroupRow, like: Message): Message {
  const stopped = row.cancelled ? "cancelled" : "complete";
  const status = row.failed ? "error" : stopped;
  return {
    ...like,
    id: row.id,
    turn_id: row.turn_id,
    author_type: "agent",
    type: "tool_call",
    content: "",
    metadata: { status },
  };
}

/**
 * Returns the timeline rows the setting hides, by row id. A jump target inside a group keeps its group visible.
 */
export function hiddenTimelineRows(
  timeline: Pick<SessionTimelineState, "rows" | "messages" | "readerMessages" | "path">,
  view: ToolStepsView,
): ReadonlySet<string> {
  const like = timeline.readerMessages[0];
  if (view.mode === "all" || !like) return new Set();
  const steps = timeline.rows.map((r) => (r.type === "message" ? r.message : groupStep(r, like)));
  const { keep } = view;
  const { path } = timeline;
  const target = keep && path?.includes(keep) ? path[0] : keep;
  // A pending request has no row. It counts as the newest one, so the text above it stays as its context.
  const rowIds = new Set(steps.map((m) => m.id));
  const pending = timeline.messages.filter((m) => !rowIds.has(m.id));
  return hiddenIds([...steps, ...pending], { ...view, keep: target }, timeline.readerMessages);
}

/**
 * Returns the stored setting, the message a transcript jump is heading to, which stays visible, and the session's
 * running turn, whose latest text waits until the turn ends.
 */
export function useToolStepsView(activeTurnId: string | null): ToolStepsView {
  const [mode] = useToolSteps();
  const keep = useDockviewStore((s) => s.scrollTarget?.messageId ?? null);
  return useMemo(() => ({ mode, keep, activeTurnId }), [mode, keep, activeTurnId]);
}
