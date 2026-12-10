/**
 * Jon's app-wide shortcuts on top of kandev's configurable ones: Cmd+Option+N opens the Now screen, and
 * Cmd+Option+Down / Up open the next or previous task that needs the user, from anywhere including the composer
 * and canvases. They match physical keys (KeyboardEvent.code), since Option changes the typed character on macOS.
 * Cmd+Shift+H stays with Safari web apps (home page). Cmd+Shift+[ / ] stay with kandev's panel tab cycling.
 */
import { useEffect, useRef } from "react";
import { useAppStoreApi } from "@/components/state-provider";
import { useRouter } from "@/lib/routing/client-router";
import type { KeyboardShortcut } from "@/lib/keyboard/constants";
import { useShortcutTargets } from "@/lib/keyboard/shortcut-targets";
import { getLocalStorage } from "@/lib/local-storage";
import { linkToTask } from "@/lib/links";
import { fetchNowTasks } from "@/lib/now/now-api";
import { buildNowFeed, dismissedStorageKey, nextNeeds, type Dismissed } from "@/lib/now/now-feed";

export type PersonalAction = "now" | "next" | "prev";

const combo = (key: string, mods: KeyboardShortcut["modifiers"]): KeyboardShortcut => ({
  key: key as KeyboardShortcut["key"],
  modifiers: { ctrlOrCmd: true, ...mods },
});

/** The personal shortcuts for display in the shortcut sheet, plus its own Cmd+/. */
export const PERSONAL_SHORTCUTS: Record<PersonalAction | "sheet", KeyboardShortcut> = {
  now: combo("n", { alt: true }),
  next: combo("ArrowDown", { alt: true }),
  prev: combo("ArrowUp", { alt: true }),
  sheet: combo("/", {}),
};

const ACTION_BY_CODE: Record<string, PersonalAction> = {
  KeyN: "now",
  ArrowDown: "next",
  ArrowUp: "prev",
};

/**
 * Maps a keydown to a personal action: Cmd (or Ctrl) plus Option plus N, Down or Up. Other modifier mixes return
 * null.
 */
export function personalAction(
  e: Pick<KeyboardEvent, "code" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">,
): PersonalAction | null {
  if (!(e.metaKey || e.ctrlKey) || !e.altKey || e.shiftKey) return null;
  return ACTION_BY_CODE[e.code] ?? null;
}

/**
 * Returns the task to open from the current one: the next or previous needs-you task, wrapping, approvals
 * included and dismissed rows left out. Off a task page, the first (or last) one.
 */
export function stepNeedsYou(
  feed: ReturnType<typeof buildNowFeed>,
  currentId: string | null,
  dir: "next" | "prev",
): string | null {
  const list = dir === "next" ? feed.needs : [...feed.needs].reverse();
  if (!currentId) return list[0]?.task.id ?? null;
  return nextNeeds(list, currentId, () => true)?.task.id ?? null;
}

/**
 * Binds the personal shortcuts. Mounted once next to the app shortcuts. Only the newest press navigates, and only
 * while the user is still on the page it was pressed on, so a slow task fetch never yanks them elsewhere.
 */
export function usePersonalShortcuts() {
  const router = useRouter();
  const appStore = useAppStoreApi();
  const targets = useShortcutTargets();
  const seq = useRef(0);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const act = e.defaultPrevented || e.repeat ? null : personalAction(e);
      if (!act) return;
      const ws = appStore.getState().workspaces.activeId;
      if (act !== "now" && !ws) return;
      e.preventDefault();
      if (act === "now") return router.push("/now");
      const mine = ++seq.current;
      const from = window.location.pathname;
      const current = /^\/t\/([^/?#]+)/.exec(from)?.[1] ?? null;
      const dismissed = getLocalStorage<Dismissed>(dismissedStorageKey(ws), {});
      void fetchNowTasks(ws!).then(
        (tasks) => {
          if (mine !== seq.current || window.location.pathname !== from) return;
          const id = stepNeedsYou(buildNowFeed(tasks, null, dismissed), current, act);
          if (id && id !== current) router.push(linkToTask(id));
        },
        () => {},
      );
    };
    return targets.listen("keydown", onKey, true);
  }, [router, appStore, targets]);
}
