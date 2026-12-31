/**
 * Lays out the Now screen's review band: runs of the same task as 1 row (see repeats.ts), folded to the newest rows
 * until the user asks for all of them. Holds which groups are unfolded.
 */
import { useCallback, useMemo, useState } from "react";
import type { NowItem } from "@/lib/now/now-feed";
import { groupRepeats, repeatKey, type RepeatGroup } from "@/lib/now/repeats";

/** How many review rows show before the rest fold behind 1 button. */
const REVIEW_FOLD = 12;

/**
 * Returns the groups to show, every row on screen in order (unfolded earlier runs included), how many groups there
 * are and are folded, and the actions that unfold the list or 1 group.
 */
export function useReviewList(all: NowItem[]) {
  const [full, setFull] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const groups = useMemo(() => groupRepeats(all), [all]);
  // A fold that would hide a single row costs as much space as the row.
  const folds = !full && groups.length > REVIEW_FOLD + 1;
  const shown = useMemo(() => (folds ? groups.slice(0, REVIEW_FOLD) : groups), [folds, groups]);
  const isOpen = useCallback(
    (g: RepeatGroup) => g.earlier.length > 0 && open.has(repeatKey(g.lead)),
    [open],
  );
  const leads = useMemo(() => shown.map((g) => g.lead), [shown]);
  const rows = useMemo(
    () => shown.flatMap((g) => (isOpen(g) ? [g.lead, ...g.earlier] : [g.lead])),
    [shown, isOpen],
  );
  const toggle = useCallback((g: RepeatGroup) => {
    const key = repeatKey(g.lead);
    setOpen((cur) => {
      const next = new Set(cur);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }, []);
  // The button goes away with the fold, so focus moves to the first row it uncovers.
  const unfold = () => {
    const first = groups[shown.length].lead;
    setFull(true);
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(`li[data-task-id="${CSS.escape(first.task.id)}"] a`)
        ?.focus(),
    );
  };
  const folded = groups.length - shown.length;
  return { shown, leads, rows, total: groups.length, folded, isOpen, toggle, unfold };
}
