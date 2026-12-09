/**
 * Tests the personal shortcut key matching and the needs-you stepping.
 */
import { describe, expect, it } from "vitest";
import { buildNowFeed, type NowTask } from "@/lib/now/now-feed";
import { personalAction, stepNeedsYou } from "./use-personal-shortcuts";

/**
 * Builds a task asking a question (or wanting approval) at the given hour.
 */
function ask(id: string, hour: number, permission = false): NowTask {
  return {
    id,
    title: id,
    state: "IN_PROGRESS",
    workflow_id: "w",
    workflow_step_id: "s",
    updated_at: `2026-12-01T${String(hour).padStart(2, "0")}:00:00Z`,
    task_pending_action: permission ? "permission" : "clarification",
  };
}

const key = (code: string, over: Partial<KeyboardEvent> = {}) =>
  ({
    code,
    metaKey: true,
    ctrlKey: false,
    shiftKey: true,
    altKey: false,
    ...over,
  }) as KeyboardEvent;

describe("personalAction", () => {
  it("matches Cmd+Option+N/Down/Up by physical key, and leaves Cmd+Shift+H and Cmd+Shift+[ ] alone", () => {
    const alt = { shiftKey: false, altKey: true };
    expect(personalAction(key("KeyN", alt))).toBe("now");
    expect(personalAction(key("KeyH"))).toBeNull();
    expect(personalAction(key("ArrowDown", alt))).toBe("next");
    expect(personalAction(key("ArrowUp", { ...alt, metaKey: false, ctrlKey: true }))).toBe("prev");
    expect(personalAction(key("BracketRight"))).toBeNull();
    expect(personalAction(key("KeyN", { shiftKey: false }))).toBeNull();
    expect(personalAction(key("ArrowDown"))).toBeNull();
  });
});

describe("stepNeedsYou", () => {
  const feed = buildNowFeed([ask("a", 9), ask("p", 10, true), ask("b", 11)]);
  it("steps through needs-you tasks both ways, approvals included, wrapping", () => {
    expect(stepNeedsYou(feed, "a", "next")).toBe("p");
    expect(stepNeedsYou(feed, "b", "next")).toBe("a");
    expect(stepNeedsYou(feed, "a", "prev")).toBe("b");
    expect(stepNeedsYou(feed, null, "next")).toBe("a");
    expect(stepNeedsYou(feed, null, "prev")).toBe("b");
  });
});
