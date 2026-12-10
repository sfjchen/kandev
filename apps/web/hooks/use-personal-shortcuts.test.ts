/**
 * Tests the personal shortcut key matching, the needs-you stepping, and that the keys work inside a canvas.
 */
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ShortcutTargetProvider, useShortcutTargets } from "@/lib/keyboard/shortcut-targets";
import { buildNowFeed, type NowTask } from "@/lib/now/now-feed";
import { personalAction, stepNeedsYou, usePersonalShortcuts } from "./use-personal-shortcuts";

const push = vi.hoisted(() => vi.fn());
vi.mock("@/lib/routing/client-router", () => {
  const router = { push };
  return { useRouter: () => router };
});
vi.mock("@/components/state-provider", () => {
  const store = { getState: () => ({ workspaces: { activeId: "ws" } }) };
  return { useAppStoreApi: () => store };
});
afterEach(cleanup);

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

describe("usePersonalShortcuts", () => {
  it("opens Now from a focused canvas, and stops once the canvas is gone", () => {
    const frame = document.body.appendChild(document.createElement("iframe"));
    const canvas = frame.contentDocument!;
    const { result } = renderHook(
      () => {
        usePersonalShortcuts();
        return useShortcutTargets();
      },
      { wrapper: ShortcutTargetProvider },
    );
    const remove = result.current.addCanvas(canvas);
    const init = { code: "KeyN", key: "n", metaKey: true, altKey: true, bubbles: true };
    canvas.body.dispatchEvent(new KeyboardEvent("keydown", init));
    expect(push).toHaveBeenCalledExactlyOnceWith("/now");
    remove();
    canvas.body.dispatchEvent(new KeyboardEvent("keydown", init));
    expect(push).toHaveBeenCalledTimes(1);
    frame.remove();
  });
});
