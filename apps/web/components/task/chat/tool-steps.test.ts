/**
 * Tests which agent steps the chat hides under each "Agent steps" setting.
 */
import { describe, expect, it } from "vitest";
import type { Message } from "@/lib/types/http";
import { filterToolSteps } from "./tool-steps";

/**
 * Builds a message in turn t1 with the given fields.
 */
function msg(id: string, over: Partial<Message>): Message {
  return {
    id,
    session_id: "s" as Message["session_id"],
    task_id: "t" as Message["task_id"],
    turn_id: "t1",
    author_type: "agent",
    content: id,
    type: "message",
    created_at: "",
    ...over,
  };
}

const TURN = [
  msg("ask", { author_type: "user" }),
  msg("think", { type: "thinking" }),
  msg("note", {}),
  msg("read", { type: "tool_read", metadata: { status: "completed" } }),
  msg("why", {}),
  msg("fail", { type: "tool_execute", metadata: { status: "failed" } }),
  msg("sub", {
    type: "tool_call",
    metadata: { status: "completed", normalized: { kind: "subagent_task" } },
  }),
  msg("approve", { type: "tool_edit", metadata: { status: "pending" } }),
  msg("answer", {}),
];
const ids = (ms: Message[]) => ms.map((m) => m.id);

describe("filterToolSteps", () => {
  it("keeps everything when showing all", () => {
    expect(filterToolSteps(TURN, { mode: "all", keep: null })).toBe(TURN);
  });

  it("hides successful steps and the text before them, keeping failures, subagents, approvals and the answer", () => {
    const view = { mode: "hide_successful" as const, keep: null };
    expect(ids(filterToolSteps(TURN, view))).toEqual([
      "ask",
      "why",
      "fail",
      "sub",
      "approve",
      "answer",
    ]);
  });

  it("hides every finished step and subagent when hiding all, but keeps a call waiting for approval and a jump target", () => {
    expect(ids(filterToolSteps(TURN, { mode: "hide_all", keep: null }))).toEqual([
      "ask",
      "approve",
      "answer",
    ]);
    expect(ids(filterToolSteps(TURN, { mode: "hide_all", keep: "read" }))).toContain("read");
  });
});
