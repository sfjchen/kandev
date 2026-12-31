/**
 * Groups review rows that are runs of the same thing (a daily automation, the same sign-in asked again), so the list
 * shows the newest run once and says how many earlier ones wait behind it. Nothing is dropped or changed: the earlier
 * runs unfold in place. Pure functions only.
 */
import type { NowItem } from "./now-feed";

/** 1 review entry: the newest run, and the earlier runs with the same title in the same project, newest first. */
export type RepeatGroup = { lead: NowItem; earlier: NowItem[] };

/**
 * Returns what marks tasks as runs of the same thing: the project and title.
 */
export function repeatKey(item: Pick<NowItem, "task" | "repoId">): string {
  return `${item.repoId ?? ""}:${item.task.title.trim().toLowerCase()}`;
}

/**
 * Groups items by key, in the order each key first appears.
 */
export function byKey<T>(items: T[], keyOf: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups.values()];
}

/**
 * Groups review items, keeping the list's order by each group's first item. A task waiting for a reply is never
 * folded away.
 */
export function groupRepeats(items: NowItem[]): RepeatGroup[] {
  const keyOf = (i: NowItem) =>
    i.task.state === "WAITING_FOR_INPUT" ? `task:${i.task.id}` : repeatKey(i);
  return byKey(items, keyOf).map((runs) => {
    const [lead, ...earlier] = runs.sort((a, b) => Date.parse(b.since) - Date.parse(a.since));
    return { lead, earlier };
  });
}
