/**
 * Tests which agent steps the chat hides under each "Agent steps" setting.
 */
import { describe, expect, it } from "vitest";
import type { Message } from "@/lib/types/http";
import type { TimelineRow } from "@/lib/types/session-timeline";
import { filterToolSteps, hiddenTimelineRows } from "./tool-steps";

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

/**
 * Builds a timeline message row.
 */
function row(m: Message): TimelineRow {
  return { type: "message", id: m.id, turn_id: "t1", message: m };
}

/**
 * Builds an activity group the server summed up.
 */
function group(id: string, over: Partial<{ failed: boolean; running: boolean }> = {}): TimelineRow {
  return {
    type: "activity_group",
    id,
    turn_id: "t1",
    count: 2,
    running: false,
    failed: false,
    cancelled: false,
    fold_eligible: true,
    latest_action: "tool_read",
    last_id: `${id}-last`,
    epoch: "e",
    revision: "1",
    ...over,
  };
}

/**
 * Builds the timeline fields the filter reads, with pending requests outside the rows.
 */
function timeline(rows: TimelineRow[], pending: Message[] = [], path?: string[]) {
  const messages = [...rows.flatMap((r) => (r.type === "message" ? [r.message] : [])), ...pending];
  return { rows, messages, readerMessages: messages, path };
}

describe("hiddenTimelineRows", () => {
  const rows = [
    row(msg("ask", { author_type: "user" })),
    row(msg("note", {})),
    group("ok"),
    row(msg("why", {})),
    group("bad", { failed: true }),
    row(msg("answer", {})),
  ];

  it("hides nothing when showing all", () => {
    expect([...hiddenTimelineRows(timeline(rows), { ...VIEW, mode: "all" })]).toEqual([]);
  });

  it("hides activity groups and the text before them, and keeps the answer", () => {
    const hidden = hiddenTimelineRows(timeline(rows), { ...VIEW, mode: "hide_all" });
    expect([...hidden].sort()).toEqual(["bad", "note", "ok", "why"]);
  });

  it("keeps a group with a failure when hiding successful steps", () => {
    const hidden = hiddenTimelineRows(timeline(rows), { ...VIEW, mode: "hide_successful" });
    expect([...hidden].sort()).toEqual(["note", "ok"]);
  });

  it("keeps the group a jump target sits in", () => {
    const view = { mode: "hide_all" as const, keep: "read", activeTurnId: null };
    expect(hiddenTimelineRows(timeline(rows, [], ["ok", "read"]), view).has("ok")).toBe(false);
  });

  it("keeps the running turn's text above a pending question, and hides it otherwise", () => {
    const live = [row(msg("ask", { author_type: "user" })), row(msg("context", {}))];
    const view = { mode: "hide_all" as const, keep: null, activeTurnId: "t1" };
    const q = msg("q", { type: "clarification_request", metadata: { status: "pending" } });
    expect([...hiddenTimelineRows(timeline(live, [q]), view)]).toEqual([]);
    expect([...hiddenTimelineRows(timeline(live), view)]).toEqual(["context"]);
  });
});
