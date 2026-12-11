/**
 * Shares unchanged review files across rebuilds of the merged diff list, so a git status or diff update that
 * touches 1 file lets every other file row skip its re-render.
 */
import { useMemo, useRef } from "react";
import { reviewFileKey, type ReviewFile } from "@/components/review/types";

/**
 * Returns true when 2 values match, comparing plain objects 1 level deep by their own fields.
 */
function sameField(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => (a as Record<string, unknown>)[k] === (b as Record<string, unknown>)[k]);
}

/**
 * Returns true when 2 review files carry the same fields and values.
 */
function sameFile(a: ReviewFile, b: ReviewFile): boolean {
  const ka = Object.keys(a) as Array<keyof ReviewFile>;
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => sameField(a[k], b[k]));
}

/**
 * Returns `next` with each file that matches its previous version replaced by that previous object, and the
 * previous array itself when every file and the order are unchanged.
 */
export function shareReviewFiles(prev: ReviewFile[], next: ReviewFile[]): ReviewFile[] {
  if (prev === next || prev.length === 0) return next;
  const byKey = new Map(prev.map((f) => [reviewFileKey(f), f]));
  let same = prev.length === next.length;
  const out = next.map((f, i) => {
    const old = byKey.get(reviewFileKey(f));
    const keep = old && sameFile(old, f) ? old : f;
    if (keep !== prev[i]) same = false;
    return keep;
  });
  return same ? prev : out;
}

/**
 * Returns the merged file list with unchanged file objects carried over from the previous render.
 */
export function useSharedReviewFiles(next: ReviewFile[]): ReviewFile[] {
  const prev = useRef<ReviewFile[]>([]);
  return useMemo(() => (prev.current = shareReviewFiles(prev.current, next)), [next]);
}
