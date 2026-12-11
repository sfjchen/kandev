import { useLayoutEffect, useMemo, useRef } from "react";
import type { WorkflowSnapshotData } from "@/lib/state/slices/kanban/types";
import type { ActiveThread } from "./active-threads";

/** Keep surviving columns stable during replies. A departing thread releases its slot. */
export function applyStableThreadOrder(
  previousOrder: readonly string[],
  threads: readonly ActiveThread[],
  maxItems: number | null = null,
): ActiveThread[] {
  const byTaskId = new Map(threads.map((thread) => [thread.taskId, thread]));
  const held = previousOrder
    .map((taskId) => byTaskId.get(taskId))
    .filter((thread): thread is ActiveThread => thread !== undefined);

  const heldIds = new Set(held.map((thread) => thread.taskId));
  const arrived = threads.filter((thread) => !heldIds.has(thread.taskId));
  const ordered = [...held, ...arrived];
  return maxItems === null ? ordered : ordered.slice(0, Math.max(0, maxItems));
}

type LiveThreadView = {
  workspaceId: string;
  snapshots: Record<string, WorkflowSnapshotData>;
  matches: readonly ActiveThread[];
};

/** Existing inactive tasks are known at readiness. Later tasks count only on their first match. */
function useNewThreadMatch(live: LiveThreadView | undefined): boolean {
  const history = useRef<{ workspaceId: string; ids: Set<string> } | null>(null);
  // Only the layout effect records matches, so a discarded render cannot consume an arrival.
  const known = history.current;
  const hasNewMatch =
    !!live &&
    (known?.workspaceId !== live.workspaceId ||
      live.matches.some(({ taskId }) => !known.ids.has(taskId)));

  useLayoutEffect(() => {
    if (!live) {
      history.current = null;
      return;
    }
    if (!hasNewMatch) return;
    if (history.current?.workspaceId !== live.workspaceId) {
      const ids = new Set<string>();
      for (const snapshot of Object.values(live.snapshots)) {
        for (const task of snapshot.tasks) ids.add(task.id);
      }
      history.current = { workspaceId: live.workspaceId, ids };
    }
    // Include matches beyond the cap so their next activity cannot reset the deck.
    for (const match of live.matches) history.current.ids.add(match.taskId);
  }, [live, hasNewMatch]);
  return hasNewMatch;
}

/** Only committed renders can consume an arrival or change the reader's order. */
export function useStableThreadOrder(
  threads: ActiveThread[],
  resetKey?: string | number,
  options: {
    /** Sorted/capped columns to use for an intentional reset. */
    resetThreads?: ActiveThread[];
    /** Hard admission bound for normal live reconciliation. */
    maxItems?: number | null;
    live?: LiveThreadView;
    /** Order the reader dragged into place; a new array replaces the held order once. */
    manualOrder?: readonly string[] | null;
  } = {},
): ActiveThread[] {
  const orderRef = useRef<string[]>([]);
  const appliedManualRef = useRef<readonly string[] | null>(null);
  const resetKeyRef = useRef<string | number | undefined>(resetKey);
  const hasNewMatch = useNewThreadMatch(options.live);
  const manualOrder = options.manualOrder ?? null;
  // A new match re-sorts the deck, except over an order the reader dragged into place: there it joins at the end.
  const isReset = (hasNewMatch && !manualOrder) || resetKeyRef.current !== resetKey;
  const resetThreads = options.resetThreads ?? threads;
  const maxItems = options.maxItems ?? null;
  const source = isReset ? resetThreads : threads;
  const pendingManual = manualOrder !== appliedManualRef.current ? manualOrder : null;
  const previousOrder = isReset ? [] : (pendingManual ?? orderRef.current);
  const ordered = useMemo(
    () => applyStableThreadOrder(previousOrder, source, maxItems),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the ref is the
    // carried-over order, deliberately read without re-running on its change.
    [maxItems, resetKey, source, pendingManual],
  );
  useLayoutEffect(() => {
    orderRef.current = ordered.map((thread) => thread.taskId);
    resetKeyRef.current = resetKey;
    appliedManualRef.current = manualOrder;
  }, [ordered, resetKey, manualOrder]);
  return ordered;
}
