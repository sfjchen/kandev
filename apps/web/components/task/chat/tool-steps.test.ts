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
  msg("approve", { type: "tool_edit", metadata: { status: "pending", tool_call_id: "c1" } }),
  msg("perm", {
    type: "permission_request",
    metadata: { tool_call_id: "c1", status: "pending", request_id: "r1" },
  }),
  msg("answer", {}),
];
const VIEW = { keep: null, activeTurnId: null };
const ids = (ms: Message[]) => ms.map((m) => m.id);

describe("filterToolSteps", () => {
  it("keeps everything when showing all", () => {
    expect(filterToolSteps(TURN, { ...VIEW, mode: "all" })).toBe(TURN);
  });

  it("hides successful steps and the text before them, keeping failures, subagents, approvals and the answer", () => {
    const view = { ...VIEW, mode: "hide_successful" as const };
    expect(ids(filterToolSteps(TURN, view))).toEqual([
      "ask",
      "why",
      "fail",
      "sub",
      "approve",
      "perm",
      "answer",
    ]);
  });

  it("hides every finished step and subagent when hiding all, but keeps a call waiting for approval and a jump target", () => {
    expect(ids(filterToolSteps(TURN, { ...VIEW, mode: "hide_all" }))).toEqual([
      "ask",
      "approve",
      "perm",
      "answer",
    ]);
    expect(ids(filterToolSteps(TURN, { ...VIEW, mode: "hide_all", keep: "read" }))).toContain(
      "read",
    );
  });

  it("never shows a running step or the running turn's trailing text, so neither appears and then vanishes", () => {
    const live = [
      msg("ask", { author_type: "user" }),
      msg("plan", {}),
      msg("more", {}),
      msg("grep", { type: "tool_search", metadata: { status: "in_progress", tool_call_id: "c2" } }),
      msg("edit", { type: "tool_edit", metadata: { status: "pending", tool_call_id: "c3" } }),
      msg("draft", {}),
    ];
    for (const mode of ["hide_all", "hide_successful"] as const) {
      expect(ids(filterToolSteps(live, { mode, keep: null, activeTurnId: "t1" }))).toEqual(["ask"]);
      expect(ids(filterToolSteps(live, { mode, keep: null, activeTurnId: null }))).toEqual([
        "ask",
        "draft",
      ]);
    }
  });

  it("shows the running turn's text when something visible follows it", () => {
    const asking = [msg("context", {}), msg("q", { type: "clarification_request", metadata: {} })];
    const view = { mode: "hide_all" as const, keep: null, activeTurnId: "t1" };
    expect(ids(filterToolSteps(asking, view))).toEqual(["context", "q"]);
  });

  it("keeps a running subagent whose child waits on approval, and hides calls whose request was answered", () => {
    const run = [
      msg("sub", {
        type: "tool_call",
        metadata: {
          status: "in_progress",
          tool_call_id: "p1",
          normalized: { kind: "subagent_task" },
        },
      }),
      msg("child", {
        type: "tool_edit",
        metadata: { status: "pending", tool_call_id: "c4", parent_tool_call_id: "p1" },
      }),
      msg("ask", {
        type: "permission_request",
        metadata: { tool_call_id: "c4", status: "pending", request_id: "r2" },
      }),
      msg("done", { type: "tool_edit", metadata: { status: "completed", tool_call_id: "c5" } }),
      msg("old", {
        type: "permission_request",
        metadata: { tool_call_id: "c5", status: "expired", request_id: "r3" },
      }),
    ];
    const view = { mode: "hide_all" as const, keep: null, activeTurnId: "t1" };
    expect(ids(filterToolSteps(run, view))).toEqual(["sub", "child", "ask", "old"]);
  });
});
