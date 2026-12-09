/**
 * Hides agent steps from the chat transcript by the "Agent steps" setting. "hide_successful" drops thinking and
 * completed tool calls. "hide_all" (replies only, the default) drops every finished step, including subagent runs
 * and context compaction notes. Both keep tool calls still pending or running (an approval waits on them), rich
 * output and a jump target, and drop the agent's text right before a hidden step, keeping each turn's last text,
 * which is its answer.
 */
import { useMemo } from "react";
import { useDockviewStore } from "@/lib/state/dockview-store";
import { useToolSteps, type ToolSteps } from "@/components/theme/appearance";
import type { Message, MessageType } from "@/lib/types/http";
import { isTerminalToolCallStatus, normalizeToolCallStatus } from "@/lib/utils/tool-call-status";
import { isContextCompactionMessage, isRichOutputMessage, isSubagentMessage } from "./types";

export type ToolStepsView = { mode: ToolSteps; keep: string | null };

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
 * Reports whether the setting hides a step: thinking always, a finished tool call when it completed or when
 * hiding all, and a finished subagent or compaction note only when hiding all. Rich output is a reply, never a step.
 */
function hidesStep(m: Message, mode: ToolSteps): boolean {
  if (!STEP_TYPES.has(m.type) || isRichOutputMessage(m)) return false;
  if (m.type === "thinking") return true;
  const status = (m.metadata as { status?: string } | undefined)?.status;
  if (isSubagentMessage(m) || isContextCompactionMessage(m)) {
    return mode === "hide_all" && (status === undefined || isTerminalToolCallStatus(status));
  }
  if (!isTerminalToolCallStatus(status)) return false;
  return mode === "hide_all" || normalizeToolCallStatus(status) === "complete";
}

/**
 * Returns the messages the chat shows under the setting. "all" returns the same array.
 */
export function filterToolSteps(messages: Message[], { mode, keep }: ToolStepsView): Message[] {
  if (mode === "all") return messages;
  const hidden = new Set(
    messages.filter((m) => m.id !== keep && hidesStep(m, mode)).map((m) => m.id),
  );
  const lastText = new Map<string, string>();
  for (const m of messages) if (m.turn_id && isAgentText(m)) lastText.set(m.turn_id, m.id);
  messages.forEach((m, i) => {
    if (!m.turn_id || m.id === keep || !isAgentText(m) || lastText.get(m.turn_id) === m.id) return;
    const next = messages.slice(i + 1).find((n) => n.turn_id === m.turn_id);
    if (next && hidden.has(next.id)) hidden.add(m.id);
  });
  return hidden.size ? messages.filter((m) => !hidden.has(m.id)) : messages;
}

/**
 * Returns the stored setting and the message a transcript jump is heading to, which stays visible.
 */
export function useToolStepsView(): ToolStepsView {
  const [mode] = useToolSteps();
  const keep = useDockviewStore((s) => s.scrollTarget?.messageId ?? null);
  return useMemo(() => ({ mode, keep }), [mode, keep]);
}
