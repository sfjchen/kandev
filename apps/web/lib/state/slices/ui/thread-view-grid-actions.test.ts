import { describe, expect, it } from "vitest";
import type { UISliceState } from "./types";
import { DEFAULT_THREAD_VIEW, GRID_THREAD_VIEW_ID } from "./thread-view-builtins";
import {
  appendGridTaskIds,
  buildThreadGridActions,
  MAX_GRID_TASKS,
  reorderTaskIds,
} from "./thread-view-grid-actions";

type State = UISliceState["threadViews"];

function harness(): { state: State; actions: ReturnType<typeof buildThreadGridActions> } {
  const state = {
    views: [{ ...DEFAULT_THREAD_VIEW }],
    activeViewId: DEFAULT_THREAD_VIEW.id,
    draft: null,
    syncError: null,
    syncPending: false,
    deferredServerState: null,
    orderResetGeneration: 0,
  } as State;
  return { state, actions: buildThreadGridActions((fn) => void fn(state)) };
}

const gridIds = (state: State) => {
  const grid = state.views.find((view) => view.id === GRID_THREAD_VIEW_ID);
  return grid?.taskScope.taskIds;
};

describe("thread grid actions", () => {
  it("creates the Grid view on first open, appends later picks and replaces on request", () => {
    const { state, actions } = harness();
    actions.openThreadsInGrid(["a", "b"]);
    expect(state.activeViewId).toBe(GRID_THREAD_VIEW_ID);
    expect(gridIds(state)).toEqual(["a", "b"]);
    actions.openThreadsInGrid(["b", "c"]);
    expect(gridIds(state)).toEqual(["a", "b", "c"]);
    actions.openThreadsInGrid(["d"], { replace: true });
    expect(gridIds(state)).toEqual(["d"]);
  });

  it("retires the Grid view when its last chat is removed", () => {
    const { state, actions } = harness();
    actions.openThreadsInGrid(["a", "b"]);
    actions.removeThreadFromView("a");
    expect(gridIds(state)).toEqual(["b"]);
    actions.removeThreadFromView("b");
    expect(gridIds(state)).toBeUndefined();
    expect(state.activeViewId).toBe(DEFAULT_THREAD_VIEW.id);
  });

  it("saves a dragged order only for selection-sorted picked views", () => {
    const { state, actions } = harness();
    actions.reorderThreadViewTasks(["x"]);
    expect(state.views[0].taskScope.taskIds).toEqual([]);
    actions.openThreadsInGrid(["a", "b", "c"]);
    actions.reorderThreadViewTasks(["c", "a", "b"]);
    expect(gridIds(state)).toEqual(["c", "a", "b"]);
  });
});

describe("thread grid actions with unsaved edits", () => {
  it("refuses to open the Grid while another view holds a draft", () => {
    const { state, actions } = harness();
    const draft = { ...DEFAULT_THREAD_VIEW, baseViewId: DEFAULT_THREAD_VIEW.id };
    state.draft = draft;
    actions.openThreadsInGrid(["a"]);
    expect(state.draft).toBe(draft);
    expect(state.activeViewId).toBe(DEFAULT_THREAD_VIEW.id);
    expect(gridIds(state)).toBeUndefined();
  });

  it("edits the open draft instead of the saved view", () => {
    const { state, actions } = harness();
    actions.openThreadsInGrid(["a", "b", "c"]);
    const grid = state.views.find((view) => view.id === GRID_THREAD_VIEW_ID)!;
    state.draft = {
      ...grid,
      baseViewId: grid.id,
      taskScope: { mode: "selected", taskIds: ["a", "b", "c"] },
    };
    actions.reorderThreadViewTasks(["c", "b", "a"]);
    actions.removeThreadFromView("b");
    expect(state.draft?.taskScope.taskIds).toEqual(["c", "a"]);
    expect(gridIds(state)).toEqual(["a", "b", "c"]);
  });

  it("keeps the last chat of a reader's own picked view", () => {
    const { state, actions } = harness();
    state.views.push({
      ...DEFAULT_THREAD_VIEW,
      id: "mine",
      name: "Mine",
      taskScope: { mode: "selected", taskIds: ["a"] },
    });
    state.activeViewId = "mine";
    actions.removeThreadFromView("a");
    expect(state.views.find((view) => view.id === "mine")?.taskScope.taskIds).toEqual(["a"]);
  });
});

describe("grid ID helpers", () => {
  it("dedupes appends and keeps the newest picks within the backend limit", () => {
    const many = Array.from({ length: MAX_GRID_TASKS }, (_, i) => `t${i}`);
    const next = appendGridTaskIds(many, ["t0", "new"]);
    expect(next).toHaveLength(MAX_GRID_TASKS);
    expect(next.at(-1)).toBe("new");
    expect(next[0]).toBe("t1");
  });

  it("reorders known IDs and keeps unshown ones after them", () => {
    expect(reorderTaskIds(["a", "b", "c", "hidden"], ["c", "a", "b", "gone"])).toEqual([
      "c",
      "a",
      "b",
      "hidden",
    ]);
  });
});
