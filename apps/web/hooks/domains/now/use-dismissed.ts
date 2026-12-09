/**
 * Keeps the Now rows the user dismissed, per workspace in localStorage, so they stay hidden across reloads and
 * tabs until their state changes (see dismissKey). Each write re-reads storage first, so tabs do not erase each
 * other's dismissals, and drops entries for tasks that left the workspace or changed state.
 */
import { useCallback, useEffect, useState } from "react";
import { getLocalStorage, setLocalStorage } from "@/lib/local-storage";
import {
  classifyTask,
  dismissKey,
  type Dismissed,
  type NowItem,
  type NowTask,
} from "@/lib/now/now-feed";

/**
 * Returns the dismissed map for the workspace, a dismiss action and a restore-all action.
 */
export function useDismissed(workspaceId: string | null, tasks: NowTask[]) {
  const key = `kandev.now.dismissed.${workspaceId ?? "none"}`;
  const [dismissed, setDismissed] = useState<Dismissed>({});
  useEffect(() => {
    const load = () => setDismissed(getLocalStorage<Dismissed>(key, {}));
    load();
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) load();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [key]);
  const save = useCallback(
    (next: Dismissed) => {
      setDismissed(next);
      setLocalStorage(key, next);
    },
    [key],
  );
  const dismiss = useCallback(
    (item: NowItem) => {
      const live = new Map(tasks.map((t) => [t.id, dismissKey(classifyTask(t))]));
      const kept = Object.entries(getLocalStorage<Dismissed>(key, {})).filter(
        ([id, k]) => live.get(id) === k,
      );
      save({ ...Object.fromEntries(kept), [item.task.id]: dismissKey(item) });
    },
    [key, tasks, save],
  );
  const restoreAll = useCallback(() => save({}), [save]);
  return { dismissed, dismiss, restoreAll };
}
