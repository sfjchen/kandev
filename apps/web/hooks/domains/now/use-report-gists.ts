/**
 * Loads the gist of each review task's final report, so a review card says what the agent did without opening the
 * task. Reads at most 4 sessions at a time and caches each by session and state start, so a poll refetches only a
 * task whose agent spoke again.
 */
import { useEffect, useState } from "react";
import { fetchLastReport } from "@/lib/now/now-api";
import { reportGist } from "@/lib/now/decide";
import type { NowItem } from "@/lib/now/now-feed";

const CONCURRENCY = 4;
/** Gists by "session:since", shared across mounts so returning to Now shows them at once. */
const cache = new Map<string, string>();

/**
 * Returns the cache key for an item's report, or null when it has no session.
 */
function gistKey(item: NowItem): string | null {
  const sid = item.task.primary_session_id;
  return sid ? `${sid}:${item.since}` : null;
}

/**
 * Returns task id to report gist for the given review items, filling in as reads land.
 */
export function useReportGists(items: NowItem[]): Map<string, string> {
  const [, setTick] = useState(0);
  const keys = items.map((i) => `${i.task.id}=${gistKey(i) ?? ""}`).join("|");
  useEffect(() => {
    const ctl = new AbortController();
    const todo = items.filter((i) => {
      const k = gistKey(i);
      return k !== null && !cache.has(k);
    });
    const worker = async () => {
      for (let item = todo.shift(); item && !ctl.signal.aborted; item = todo.shift()) {
        const k = gistKey(item)!;
        try {
          cache.set(
            k,
            reportGist(await fetchLastReport(item.task.primary_session_id!, ctl.signal)),
          );
          setTick((n) => n + 1);
        } catch {
          // A failed read leaves the card on its git stats; the next poll tries again.
        }
      }
    };
    for (let i = 0; i < CONCURRENCY; i++) void worker();
    return () => ctl.abort();
    // keys captures every input that changes what to read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys]);
  const out = new Map<string, string>();
  for (const i of items) {
    const g = cache.get(gistKey(i) ?? "");
    if (g) out.set(i.task.id, g);
  }
  return out;
}
