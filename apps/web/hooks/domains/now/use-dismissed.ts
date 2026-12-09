/**
 * Keeps the Now rows the user dismissed, per workspace in localStorage, so they stay hidden across reloads and
 * tabs until their state changes (see dismissKey). Each write re-reads storage first, so tabs do not erase each
 * other's dismissals. Entries end once their task changes state, even if it later returns to the same one.
 */
import { useCallback, useEffect, useState } from "react";
import { getLocalStorage, setLocalStorage } from "@/lib/local-storage";
import {
  dismissKey,
  dismissedStorageKey,
  pruneDismissed,
  type Dismissed,
  type NowItem,
  type NowTask,
} from "@/lib/now/now-feed";

/**
 * Returns the dismissed map for the workspace, a dismiss action and a restore-all action.
 */
export function useDismissed(workspaceId: string | null, tasks: NowTask[]) {
  const key = dismissedStorageKey(workspaceId);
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
  useEffect(() => {
    const stored = getLocalStorage<Dismissed>(key, {});
    const kept = pruneDismissed(stored, tasks);
    if (Object.keys(kept).length < Object.keys(stored).length) save(kept);
  }, [key, tasks, save]);
  const dismiss = useCallback(
    (item: NowItem) => {
      const kept = pruneDismissed(getLocalStorage<Dismissed>(key, {}), tasks, true);
      save({ ...kept, [item.task.id]: dismissKey(item) });
    },
    [key, tasks, save],
  );
  const restoreAll = useCallback(() => save({}), [save]);
  return { dismissed, dismiss, restoreAll };
}
