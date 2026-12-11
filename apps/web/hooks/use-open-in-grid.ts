/**
 * Opens tasks in the Threads Grid view from any surface (Now, the sidebar,
 * the deck's own picker) and navigates there with the first task focused.
 */
import { useCallback } from "react";
import { useRouter } from "@/lib/routing/client-router";
import { useAppStore } from "@/components/state-provider";
import { linkToThreads } from "@/lib/links";

/**
 * Returns a callback that adds tasks to the Grid view (or replaces its picks) and opens it.
 */
export function useOpenInGrid() {
  const router = useRouter();
  const openThreadsInGrid = useAppStore((state) => state.openThreadsInGrid);
  const workspaceId = useAppStore((state) => state.workspaces.activeId);
  return useCallback(
    (taskIds: string[], options: { replace?: boolean; navigate?: boolean } = {}) => {
      if (taskIds.length === 0) return;
      openThreadsInGrid(taskIds, { replace: options.replace });
      if (options.navigate === false) return;
      router.push(linkToThreads(workspaceId ?? undefined, taskIds[taskIds.length - 1]));
    },
    [openThreadsInGrid, router, workspaceId],
  );
}
