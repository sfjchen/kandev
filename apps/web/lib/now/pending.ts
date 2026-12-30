/**
 * The Now header's pending counts ("2 need you · 1 cut off · 1 job stuck · 3 on track (next 6:40 AM)"), the
 * detached jobs behind them (from the kandev-plugin-meters plugin), and dismissed rows, which stay hidden until
 * their task's state changes.
 */
import { fetchJson } from "@/lib/api/client";
import type { NowFeed } from "./now-feed";

export type StuckJob = { what: string; why: string };
export type Jobs = { stuck: StuckJob[]; running: string[] };

export const JOBS_URL = "/api/plugins/kandev-plugin-meters/webhooks/jobs";

/**
 * Reads the detached jobs. Rejects when the plugin is missing or down.
 */
export async function fetchJobs(signal?: AbortSignal): Promise<Jobs> {
  const res = await fetchJson<Partial<Jobs>>(JOBS_URL, { init: { signal } });
  return { stuck: res?.stuck ?? [], running: res?.running ?? [] };
}

export type PendingCounts = {
  needYou: number;
  cutOff: number;
  stuck: number;
  onTrack: number;
  review: number;
  /** The earliest usage-limit retry among waiting tasks, as epoch ms, or null. */
  next: number | null;
};

/**
 * Counts the header groups. Need you = a question, approval, block or report ask; cut off = stopped on an error or usage
 * limit; on track = running or parked on a limit that retries by itself, plus running detached jobs.
 */
export function pendingCounts(feed: NowFeed, jobs: Jobs | null, asks = 0): PendingCounts {
  const cutOff = feed.needs.filter((i) => i.reason === "failed").length;
  const waits = feed.running
    .map((i) => Date.parse(i.task.status_summary?.quota_wait?.deadline ?? ""))
    .filter((t) => !Number.isNaN(t));
  return {
    needYou: feed.needs.length - cutOff + asks,
    cutOff,
    stuck: jobs?.stuck.length ?? 0,
    onTrack: feed.running.length + (jobs?.running.length ?? 0),
    review: feed.review.length,
    next: waits.length ? Math.min(...waits) : null,
  };
}

/**
 * Formats the counts as 1 line, leaving out zeros, e.g. "2 need you · 1 job stuck · 3 on track (next 6:40 AM)".
 */
export function pendingLine(c: PendingCounts): string {
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const next =
    c.next === null
      ? ""
      : ` (next ${new Date(c.next).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })})`;
  return [
    c.needYou && plural(c.needYou, "needs you", "need you"),
    c.cutOff && `${c.cutOff} cut off`,
    c.stuck && plural(c.stuck, "job stuck", "jobs stuck"),
    c.onTrack && `${c.onTrack} on track${next}`,
    c.review && `${c.review} to review`,
  ]
    .filter(Boolean)
    .join(" · ");
}
