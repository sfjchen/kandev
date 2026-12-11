/**
 * Opens tasks in the Threads Grid view from any surface (Now, the sidebar,
 * the deck's own picker) and navigates there with the last picked task focused.
 * Unsaved edits to another Threads view block the switch, so they are never lost.
 */
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useRouter } from "@/lib/routing/client-router";
import { useAppStore, useAppStoreApi } from "@/components/state-provider";
import { useToast } from "@/components/toast-provider";
import { linkToThreads } from "@/lib/links";
import { gridBlockedByDraft } from "@/lib/state/slices/ui/thread-view-grid-actions";

/**
 * Returns a callback that adds tasks to the Grid view (or replaces its picks) and opens it.
 */
export function useOpenInGrid() {
  const { t } = useTranslation();
  const router = useRouter();
  const { toast } = useToast();
  const store = useAppStoreApi();
  const openThreadsInGrid = useAppStore((state) => state.openThreadsInGrid);
  const workspaceId = useAppStore((state) => state.workspaces.activeId);
  return useCallback(
    (taskIds: string[], options: { replace?: boolean; navigate?: boolean } = {}) => {
      if (taskIds.length === 0) return;
      const blocked = gridBlockedByDraft(store.getState().threadViews);
      if (blocked) toast({ title: t("threads:gridDraftBlocked"), variant: "error" });
      else openThreadsInGrid(taskIds, { replace: options.replace });
      if (options.navigate === false) return;
      const focus = blocked ? undefined : taskIds[taskIds.length - 1];
      router.push(linkToThreads(workspaceId ?? undefined, focus));
    },
    [openThreadsInGrid, router, store, t, toast, workspaceId],
  );
}
