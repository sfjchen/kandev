/**
 * Classifies tasks for the Now screen: what needs the user, what to review, and what is running.
 * Pure functions only, so the hook and the tests share one source of truth.
 */
import type { TaskPendingAction, TaskSessionState, TaskState } from "@/lib/types/http";
import type { TaskStatusSummary } from "@/lib/types/task-status-summary";

/** The task fields the Now screen reads from a sidebar query entry. */
export type NowTask = {
  id: string;
  title: string;
  state: TaskState;
  workflow_id: string;
  workflow_step_id: string;
  updated_at: string;
  created_at?: string;
  primary_session_id?: string | null;
  /** The agent profile's display name, e.g. "Opus · sp (Stanford personal)". */
  primary_agent_name?: string | null;
  primary_session_state?: TaskSessionState | null;
  primary_session_pending_action?: TaskPendingAction | null;
  task_pending_action?: TaskPendingAction | null;
  session_count?: number;
  active_subagent_count?: number;
  repositories?: Array<{ repository_id: string }>;
  status_summary?: TaskStatusSummary | null;
};

export type NowBucket = "needs" | "review" | "running" | "rest";

export type NowReason =
  | "approval"
  | "question"
  | "failed"
  | "blocked"
  | "review"
  | "running"
  | "queued"
  | "quota";

export type NowItem = {
  task: NowTask;
  bucket: NowBucket;
  reason: NowReason | null;
  /** The 1-line text under the title: an error, a question hint, or live activity. */
  preview: string;
  /** When the current state began, used for "waiting 14m" and sort order. */
  since: string;
  unread: boolean;
  repoId: string | null;
};

export type NowFeed = {
  needs: NowItem[];
  review: NowItem[];
  running: NowItem[];
  /** Tasks never started (no session yet), newest first: the queue to start or archive. */
  backlog: NowItem[];
  restCount: number;
  dismissedCount: number;
};

/** Dismissed rows: task id to the row's state key (see dismissKey) when it was dismissed. */
export type Dismissed = Record<string, string>;

/**
 * Returns the task's newest error, or null when it has none.
 */
function newestError(s: TaskStatusSummary | null | undefined) {
  return s?.active_error ?? s?.task_error ?? s?.turn_error ?? null;
}

/**
 * Returns the newest error preview on the task, or null when it has none.
 */
function errorPreview(summary: TaskStatusSummary | null | undefined): string | null {
  const err = newestError(summary);
  return err ? err.preview || "Failed" : null;
}

/**
 * Returns the localStorage key holding a workspace's dismissed Now rows.
 */
export function dismissedStorageKey(workspaceId: string | null): string {
  return `kandev.now.dismissed.${workspaceId ?? "none"}`;
}

/**
 * Returns what marks the row's current state apart from earlier spells of the same band and reason: the error
 * stamp for a failure, the retry deadline for a usage limit, the primary session for live or queued work (whose
 * activity time moves while it runs), and otherwise the state start, which holds still while the task waits on
 * the user and moves when the agent asks again.
 */
function stateMark(item: Pick<NowItem, "reason" | "task" | "since">): string {
  if (item.reason === "failed")
    return newestError(item.task.status_summary)?.stamp ?? item.task.primary_session_id ?? "";
  if (item.reason === "quota") return item.task.status_summary?.quota_wait?.deadline ?? "";
  if (item.reason === "running" || item.reason === "queued")
    return item.task.primary_session_id ?? "";
  return item.since;
}

/**
 * Returns what a dismissal remembers about a row: its band, reason and state mark. A change in any of them,
 * such as a running task asking for permission, brings the row back.
 */
export function dismissKey(item: Pick<NowItem, "bucket" | "reason" | "task" | "since">): string {
  return `${item.bucket}:${item.reason ?? ""}:${stateMark(item)}`;
}

/**
 * Drops dismissals whose task changed state since. With dropMissing, also drops tasks absent from the list; a
 * partial list (still loading) should keep them.
 */
export function pruneDismissed(
  dismissed: Dismissed,
  tasks: NowTask[],
  dropMissing = false,
): Dismissed {
  const live = new Map(tasks.map((t) => [t.id, dismissKey(classifyTask(t))]));
  const kept = Object.entries(dismissed).filter(([id, k]) => {
    const cur = live.get(id);
    return cur === undefined ? !dropMissing : cur === k;
  });
  return Object.fromEntries(kept);
}

/**
 * Reports whether a classified row is dismissed.
 */
function isDismissed(item: NowItem, dismissed: Dismissed): boolean {
  return item.bucket !== "rest" && dismissed[item.task.id] === dismissKey(item);
}

const LIVE_STATES: ReadonlySet<string> = new Set(["RUNNING", "STARTING"]);
const RESTING_TASK_STATES: ReadonlySet<string> = new Set([
  "COMPLETED",
  "CANCELLED",
  "TODO",
  "CREATED",
]);

/**
 * Picks the timestamp the task's current state started at, falling back to its last update.
 */
function stateSince(task: NowTask): string {
  const s = task.status_summary;
  return s?.last_activity_at ?? s?.updated_at ?? task.updated_at;
}

/**
 * Formats a short running-activity line from the summary, e.g. "generating · 2 subagents".
 */
function activityLine(task: NowTask): string {
  const s = task.status_summary;
  const parts: string[] = [];
  if (s?.foreground_activity)
    parts.push(s.foreground_activity === "generating" ? "Working" : "Background work");
  const subs = s?.active_subagent_count ?? task.active_subagent_count ?? 0;
  if (subs > 0) parts.push(`${subs} subagent${subs === 1 ? "" : "s"}`);
  return parts.join(" · ") || "Working";
}

/**
 * Formats the review preview from git stats, e.g. "3 files · +40 −2", or a plain fallback.
 */
function reviewLine(task: NowTask): string {
  const g = task.status_summary?.git;
  if (!g?.changed_files) return "Finished, ready to read";
  return `${g.changed_files} file${g.changed_files === 1 ? "" : "s"} · +${g.additions ?? 0} −${g.deletions ?? 0}`;
}

type Verdict = Pick<NowItem, "bucket" | "reason" | "preview">;

/**
 * Decides the bucket for a task with a pending permission or question, or returns null.
 */
function pendingVerdict(task: NowTask): Verdict | null {
  const pending = task.primary_session_pending_action ?? task.task_pending_action ?? null;
  if (pending === "permission")
    return { bucket: "needs", reason: "approval", preview: "Wants permission to continue" };
  if (pending === "clarification")
    return { bucket: "needs", reason: "question", preview: "Asked you a question" };
  return null;
}

/**
 * Decides the bucket for a failed or blocked task, or returns null when it has no problem.
 */
function problemVerdict(task: NowTask): Verdict | null {
  const err = errorPreview(task.status_summary);
  if (err || task.primary_session_state === "FAILED" || task.state === "FAILED") {
    return { bucket: "needs", reason: "failed", preview: err ?? "Session failed" };
  }
  if (task.state === "BLOCKED") return { bucket: "needs", reason: "blocked", preview: "Blocked" };
  return null;
}

/**
 * Reports whether the task has an agent working right now.
 */
function isLive(task: NowTask): boolean {
  return (
    Boolean(task.status_summary?.has_running_session) ||
    LIVE_STATES.has(task.primary_session_state ?? "")
  );
}

/**
 * Decides the bucket for a task parked on a usage limit or queued for a session slot, or returns null.
 */
function waitingVerdict(task: NowTask): Verdict | null {
  const s = task.status_summary;
  if (s?.quota_wait) {
    const at = new Date(s.quota_wait.deadline);
    const hhmm = at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    return { bucket: "running", reason: "quota", preview: `Usage limit, retries at ${hhmm}` };
  }
  if (s?.launch_queue) {
    const cap = s.launch_queue.capacity;
    const slots = cap ? ` (${cap.in_use}/${cap.limit} slots busy)` : "";
    return { bucket: "running", reason: "queued", preview: `Queued${slots}` };
  }
  return null;
}

/**
 * Decides the review bucket: finished work in an active step, or unread output anywhere.
 */
function reviewVerdict(task: NowTask, unread: boolean): Verdict | null {
  const active = !RESTING_TASK_STATES.has(task.state) && (task.session_count ?? 0) > 0;
  if (task.state !== "REVIEW" && !active && !unread) return null;
  const preview = task.state === "WAITING_FOR_INPUT" ? "Waiting for your reply" : reviewLine(task);
  return { bucket: "review", reason: "review", preview };
}

/**
 * Classifies 1 task into its Now bucket. Order: a pending question or approval, then live work
 * (so a stale error does not pin a re-running task), then usage-limit and launch waits (which can carry the
 * error that parked them), failures, review and rest.
 */
export function classifyTask(task: NowTask): NowItem {
  const unread =
    (task.status_summary?.unread_session_ids?.length ?? 0) > 0 && task.state !== "COMPLETED";
  const live: Verdict | null = isLive(task)
    ? { bucket: "running", reason: "running", preview: activityLine(task) }
    : null;
  const verdict: Verdict = pendingVerdict(task) ??
    live ??
    waitingVerdict(task) ??
    problemVerdict(task) ??
    reviewVerdict(task, unread) ?? { bucket: "rest", reason: null, preview: "" };
  return {
    task,
    ...verdict,
    since: stateSince(task),
    unread,
    repoId: task.repositories?.[0]?.repository_id ?? null,
  };
}

/**
 * Reports whether a task waits in the backlog: created or to-do, with no agent session yet.
 */
function isBacklog(task: NowTask): boolean {
  return (task.state === "CREATED" || task.state === "TODO") && !task.session_count;
}

/**
 * Returns the epoch milliseconds of an ISO timestamp, or 0 when it does not parse.
 */
function ms(iso: string): number {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
}

/**
 * Groups tasks into the Now feed. Needs-you sorts oldest wait first, review newest first,
 * running longest first, and an optional repo filter narrows every band. A dismissed row stays out
 * until its state changes (see dismissKey).
 */
export function buildNowFeed(
  tasks: NowTask[],
  repoFilter: string | null = null,
  dismissed: Dismissed = {},
): NowFeed {
  const feed: NowFeed = {
    needs: [],
    review: [],
    running: [],
    backlog: [],
    restCount: 0,
    dismissedCount: 0,
  };
  for (const task of tasks) {
    const item = classifyTask(task);
    if (repoFilter && item.repoId !== repoFilter) continue;
    if (isDismissed(item, dismissed)) {
      feed.dismissedCount++;
      continue;
    }
    if (item.bucket !== "rest") feed[item.bucket].push(item);
    else if (isBacklog(task)) feed.backlog.push(item);
    else feed.restCount++;
  }
  feed.needs.sort((a, b) => ms(a.since) - ms(b.since));
  feed.review.sort((a, b) => Number(b.unread) - Number(a.unread) || ms(b.since) - ms(a.since));
  feed.running.sort((a, b) => ms(a.since) - ms(b.since));
  feed.backlog.sort((a, b) => ms(b.task.created_at ?? b.since) - ms(a.task.created_at ?? a.since));
  return feed;
}

/**
 * Reports whether the user can answer a row inline: it has a session and is not waiting on an approval, which
 * takes its own buttons on the task page.
 */
export function canReply(item: NowItem): boolean {
  return item.reason !== "approval" && Boolean(item.task.primary_session_id);
}

/**
 * Returns the needs-you row after the given task that passes the filter (by default, rows the user can reply to),
 * wrapping to the top, or null when there is none. Pass the list reversed to step backward.
 */
export function nextNeeds(
  needs: NowItem[],
  taskId: string,
  pick: (item: NowItem) => boolean = canReply,
): NowItem | null {
  const at = needs.findIndex((i) => i.task.id === taskId);
  const order = [...needs.slice(at + 1), ...needs.slice(0, Math.max(0, at))];
  return order.find((i) => i.task.id !== taskId && pick(i)) ?? null;
}

/**
 * Counts active (non-rest, not dismissed) items per repository, for the project filter chips.
 */
export function countByRepo(
  tasks: NowTask[],
  dismissed: Dismissed = {},
): Map<string, { active: number; needs: number }> {
  const counts = new Map<string, { active: number; needs: number }>();
  for (const task of tasks) {
    const item = classifyTask(task);
    if (item.bucket === "rest" || !item.repoId || isDismissed(item, dismissed)) continue;
    const c = counts.get(item.repoId) ?? { active: 0, needs: 0 };
    c.active++;
    if (item.bucket === "needs") c.needs++;
    counts.set(item.repoId, c);
  }
  return counts;
}

/**
 * Formats a compact age like "now", "4m", "2h" or "3d" from an ISO timestamp to the given time.
 */
export function shortAge(iso: string, now: number = Date.now()): string {
  const mins = Math.max(0, Math.floor((now - ms(iso)) / 60000));
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  return hours < 48 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

/**
 * Drops the given tasks from the review band: their report's asks show as decision cards.
 */
export function withoutAsked(view: NowFeed, taskIds: string[]): NowFeed {
  const asked = new Set(taskIds);
  return asked.size ? { ...view, review: view.review.filter((i) => !asked.has(i.task.id)) } : view;
}
