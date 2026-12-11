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
 * Returns where the active view's picks and sort live: its unsaved draft when one is open, else the saved view.
 */
function editableTarget(state: ThreadViewsState): Pick<ThreadView, "taskScope" | "sort"> | null {
  const view = state.views.find((candidate) => candidate.id === state.activeViewId);
  if (!view) return null;
  return state.draft?.baseViewId === view.id ? state.draft : view;
}

/**
 * Tells whether opening chats in the Grid would strand unsaved edits to another view.
 */
export function gridBlockedByDraft(state: Pick<ThreadViewsState, "draft">): boolean {
  return Boolean(state.draft && state.draft.baseViewId !== GRID_THREAD_VIEW_ID);
}

/**
 * Builds the Grid action family on the shared serialized saved-view write path. Unsaved
 * configurator edits are never dropped: edits land in the open draft, and opening the Grid
 * refuses while another view has one.
 */
export function buildThreadGridActions(mutate: Mutate) {
  return {
    openThreadsInGrid: (taskIds: string[], options: { replace?: boolean } = {}) =>
      mutate((state) => {
        if (taskIds.length === 0 || gridBlockedByDraft(state)) return false;
        let grid = state.views.find((view) => view.id === GRID_THREAD_VIEW_ID);
        if (!grid) {
          if (state.views.length >= MAX_THREAD_VIEWS) return false;
          grid = createGridThreadView([]);
          state.views.push(grid);
        }
        state.activeViewId = GRID_THREAD_VIEW_ID;
        const target = editableTarget(state) ?? grid;
        const kept = target.taskScope.mode === "selected" ? target.taskScope.taskIds : [];
        const current = options.replace ? [] : kept;
        target.taskScope = { mode: "selected", taskIds: appendGridTaskIds(current, taskIds) };
      }),
    removeThreadFromView: (taskId: string) =>
      mutate((state) => {
        const target = editableTarget(state);
        if (!target || target.taskScope.mode !== "selected") return false;
        const next = target.taskScope.taskIds.filter((id) => id !== taskId);
        if (next.length === target.taskScope.taskIds.length) return false;
        if (next.length > 0 || state.draft) {
          target.taskScope = { mode: "selected", taskIds: next };
          return;
        }
        // A saved selected scope cannot be empty: the Grid retires, a reader's own view keeps its last chat.
        if (state.activeViewId !== GRID_THREAD_VIEW_ID) return false;
        state.views = state.views.filter((view) => view.id !== GRID_THREAD_VIEW_ID);
        if (state.views.length === 0) state.views.push({ ...DEFAULT_THREAD_VIEW });
        state.activeViewId = state.views[0].id;
      }),
    reorderThreadViewTasks: (orderedTaskIds: string[]) =>
      mutate((state) => {
        const target = editableTarget(state);
        if (!target || target.taskScope.mode !== "selected" || target.sort.key !== "selection") {
          return false;
        }
        const current = target.taskScope.taskIds;
        const desc = target.sort.direction === "desc";
        const shown = desc ? [...orderedTaskIds].reverse() : orderedTaskIds;
        const next = reorderTaskIds(current, shown);
        if (next.every((id, index) => id === current[index])) return false;
        target.taskScope = { mode: "selected", taskIds: next };
      }),
  };
}
