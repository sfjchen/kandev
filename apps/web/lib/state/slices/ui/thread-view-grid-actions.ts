/**
 * Grid actions for the Threads deck: the built-in Grid view collects chats a
 * reader opens from the Now screen, the sidebar or the deck's own picker, and
 * pane controls reorder or remove them. Every write goes through the same
 * backend-owned saved-view path as the configurator.
 */
import type { UISliceState } from "./types";
import type { ThreadView } from "./thread-view-types";
import {
  DEFAULT_THREAD_VIEW,
  GRID_THREAD_VIEW_ID,
  GRID_THREAD_VIEW_NAME,
  MAX_THREAD_VIEWS,
} from "./thread-view-builtins";

/** Backend limit on selected task IDs in one saved view. */
export const MAX_GRID_TASKS = 200;

type ThreadViewsState = UISliceState["threadViews"];
type Mutate = (fn: (state: ThreadViewsState) => boolean | void) => void;

/**
 * Builds the Grid view: the reader's own picks in pick order, auto-tiled, no column cap.
 */
export function createGridThreadView(taskIds: string[]): ThreadView {
  return {
    id: GRID_THREAD_VIEW_ID,
    name: GRID_THREAD_VIEW_NAME,
    taskScope: { mode: "selected", taskIds },
    filters: [],
    sort: { key: "selection", direction: "asc" },
    maxColumns: null,
    layout: "grid",
    autoHideComposer: false,
  };
}

/**
 * Appends new IDs after the existing ones, keeping the newest picks inside the backend limit.
 */
export function appendGridTaskIds(current: readonly string[], added: readonly string[]): string[] {
  const merged = [...current];
  for (const id of added) if (id && !merged.includes(id)) merged.push(id);
  return merged.slice(-MAX_GRID_TASKS);
}

/**
 * Returns `ids` in the order given by `ordered`, keeping IDs `ordered` omits at their old slots' end.
 */
export function reorderTaskIds(ids: readonly string[], ordered: readonly string[]): string[] {
  const known = new Set(ids);
  const head = ordered.filter((id) => known.has(id));
  const seen = new Set(head);
  return [...head, ...ids.filter((id) => !seen.has(id))];
}

/**
 * Removes a view and falls back to the built-in default view when none remain.
 */
function dropView(state: ThreadViewsState, viewId: string) {
  state.views = state.views.filter((view) => view.id !== viewId);
  if (state.views.length === 0) state.views.push({ ...DEFAULT_THREAD_VIEW });
  if (state.activeViewId === viewId) state.activeViewId = state.views[0].id;
}

/**
 * Builds the Grid action family on the shared serialized saved-view write path.
 */
export function buildThreadGridActions(mutate: Mutate) {
  return {
    openThreadsInGrid: (taskIds: string[], options: { replace?: boolean } = {}) =>
      mutate((state) => {
        if (taskIds.length === 0) return false;
        let grid = state.views.find((view) => view.id === GRID_THREAD_VIEW_ID);
        if (!grid) {
          if (state.views.length >= MAX_THREAD_VIEWS) return false;
          grid = createGridThreadView([]);
          state.views.push(grid);
        }
        const kept = grid.taskScope.mode === "selected" ? grid.taskScope.taskIds : [];
        const current = options.replace ? [] : kept;
        grid.taskScope = { mode: "selected", taskIds: appendGridTaskIds(current, taskIds) };
        state.activeViewId = GRID_THREAD_VIEW_ID;
        state.draft = null;
      }),
    removeThreadFromView: (taskId: string) =>
      mutate((state) => {
        const view = state.views.find((candidate) => candidate.id === state.activeViewId);
        if (!view || view.taskScope.mode !== "selected") return false;
        const next = view.taskScope.taskIds.filter((id) => id !== taskId);
        if (next.length === view.taskScope.taskIds.length) return false;
        state.draft = null;
        // A saved selected scope cannot be empty, so the last removal retires the view.
        if (next.length === 0) dropView(state, view.id);
        else view.taskScope = { mode: "selected", taskIds: next };
      }),
    reorderThreadViewTasks: (orderedTaskIds: string[]) =>
      mutate((state) => {
        const view = state.views.find((candidate) => candidate.id === state.activeViewId);
        if (!view || view.taskScope.mode !== "selected" || view.sort.key !== "selection") {
          return false;
        }
        const current = view.taskScope.taskIds;
        const desc = view.sort.direction === "desc";
        const shown = desc ? [...orderedTaskIds].reverse() : orderedTaskIds;
        const next = reorderTaskIds(current, shown);
        if (next.every((id, index) => id === current[index])) return false;
        view.taskScope = { mode: "selected", taskIds: next };
        state.draft = null;
      }),
  };
}
