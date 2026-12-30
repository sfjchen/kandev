/**
 * Loads each review task's final report, so a review card says what the agent did without opening the task and the
 * asks in it become decision cards. Reads at most 4 sessions at a time and caches each by session and state start, so
 * a poll refetches only a task whose agent spoke again.
 */
import { useEffect, useMemo, useState } from "react";
import { fetchLastReport } from "@/lib/now/now-api";
import type { Report } from "@/lib/now/asks";
import type { NowItem } from "@/lib/now/now-feed";

const CONCURRENCY = 4;
/** Reports by "session:since" (null for a session without one), shared across mounts so Now shows them at once. */
const cache = new Map<string, Report | null>();
/** The last report read per session, shown while a newer read is on its way, so a card in use never blinks out. */
const latest = new Map<string, Report | null>();

/**
 * Returns the cache key for an item's report, or null when it has no session.
 */
function reportKey(item: NowItem): string | null {
  const sid = item.task.primary_session_id;
  return sid ? `${sid}:${item.since}` : null;
}

/**
 * Returns task id to final report for the given review items, filling in as reads land.
 */
export function useReports(items: NowItem[]): Map<string, Report> {
  const [tick, setTick] = useState(0);
  const keys = items.map((i) => `${i.task.id}=${reportKey(i) ?? ""}`).join("|");
  useEffect(() => {
    const ctl = new AbortController();
    const todo = items.filter((i) => {
      const k = reportKey(i);
      return k !== null && !cache.has(k);
    });
    const worker = async () => {
      for (let item = todo.shift(); item && !ctl.signal.aborted; item = todo.shift()) {
        try {
          const sid = item.task.primary_session_id!;
          const report = await fetchLastReport(sid, ctl.signal);
          cache.set(reportKey(item)!, report);
          latest.set(sid, report);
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
  return useMemo(() => {
    const out = new Map<string, Report>();
    for (const i of items) {
      const k = reportKey(i) ?? "";
      const r = cache.has(k) ? cache.get(k) : latest.get(i.task.primary_session_id ?? "");
      if (r) out.set(i.task.id, r);
    }
    return out;
    // tick marks a landed read; keys stands for items, as above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys, tick]);
}
