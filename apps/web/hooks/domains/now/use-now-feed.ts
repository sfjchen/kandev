/**
 * Keeps the Now screen's task list fresh: reloads within 4 s of a task or session event while the page is visible,
 * every 30 s otherwise as a fallback, and on focus. Exposes optimistic Done, Start and Archive actions and Reply.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppStore } from "@/components/state-provider";
import { getWebSocketClient } from "@/lib/ws/connection";
import {
  archiveNowTask,
  fetchNowTasks,
  fetchRepoNames,
  markTaskDone,
  sendReply,
  startTask,
} from "@/lib/now/now-api";
import type { NowTask } from "@/lib/now/now-feed";

/** Shortest gap between 2 loads that task events trigger. */
const EVENT_GAP_MS = 4_000;
/** Fallback reload interval when no task event arrives, or while the page is hidden. */
const IDLE_POLL_MS = 30_000;
const TASK_EVENTS = [
  "task.created",
  "task.updated",
  "task.deleted",
  "task.state_changed",
  "task.status_summary.updated",
  "session.state_changed",
] as const;

export type NowFeedState = {
  workspaceId: string | null;
  tasks: NowTask[];
  repos: Map<string, string>;
  status: "loading" | "ready" | "error";
  refresh: () => void;
  done: (task: NowTask) => Promise<void>;
  start: (task: NowTask) => Promise<void>;
  archive: (task: NowTask) => Promise<void>;
  reply: (task: NowTask, text: string) => Promise<void>;
};

/**
 * Schedules loads: 1 within 4 s of the last load whenever a task or session event arrives while the page is visible,
 * else every 30 s, and 1 on focus or on reconnecting. Each restart bumps a generation so an older loop stops
 * instead of running beside the new one.
 */
function usePolling(load: () => Promise<void>, enabled: boolean) {
  const connected = useAppStore((s) => s.connection.status === "connected");
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let gen = 0;
    let last = 0;
    let busy = false;
    let dirty = false;
    const soon = () => Math.max(0, last + EVENT_GAP_MS - Date.now());
    const tick = async (mine: number) => {
      busy = true;
      dirty = false;
      last = Date.now();
      await load();
      // A restart during the load owns the loop now, including its busy flag and timer.
      if (mine !== gen) return;
      busy = false;
      clearTimeout(timer);
      timer = setTimeout(() => void tick(mine), dirty ? soon() : IDLE_POLL_MS);
    };
    const restart = () => {
      clearTimeout(timer);
      void tick(++gen);
    };
    const onWake = () => {
      if (!document.hidden) restart();
    };
    const onEvent = () => {
      if (document.hidden || dirty) return;
      dirty = true;
      if (busy) return;
      clearTimeout(timer);
      const mine = gen;
      timer = setTimeout(() => void tick(mine), soon());
    };
    const client = connected ? getWebSocketClient() : null;
    const offs = TASK_EVENTS.map((a) => client?.on(a, onEvent));
    restart();
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    return () => {
      gen++;
      clearTimeout(timer);
      offs.forEach((off) => off?.());
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
    };
  }, [load, enabled, connected]);
}

/**
 * Returns the previous value when the next one serializes the same, so an unchanged reload re-renders nothing.
 */
function keepIfSame<T>(prev: T, next: T, ser: (v: T) => unknown = (v) => v): T {
  return JSON.stringify(ser(prev)) === JSON.stringify(ser(next)) ? prev : next;
}

/**
 * Loads and refreshes the active workspace's tasks and repo names for the Now screen.
 */
export function useNowFeed(): NowFeedState {
  const workspaceId = useAppStore((s) => s.workspaces.activeId) || null;
  const [tasks, setTasks] = useState<NowTask[]>([]);
  const [repos, setRepos] = useState<Map<string, string>>(new Map());
  const [status, setStatus] = useState<NowFeedState["status"]>("loading");
  const hidden = useRef<Set<string>>(new Set());
  const inFlight = useRef<AbortController | null>(null);
  const wsRef = useRef(workspaceId);
  wsRef.current = workspaceId;

  const load = useCallback(async () => {
    // A load from a workspace the user has left (a late action's reload) must not abort the current one's.
    if (!workspaceId || wsRef.current !== workspaceId) return;
    inFlight.current?.abort();
    const ctl = new AbortController();
    inFlight.current = ctl;
    try {
      const [ts, rs] = await Promise.all([
        fetchNowTasks(workspaceId, ctl.signal),
        fetchRepoNames(workspaceId, ctl.signal),
      ]);
      // A load started for a workspace the user has since left must not replace the new one's rows.
      if (ctl.signal.aborted || wsRef.current !== workspaceId) return;
      const shown = ts.filter((t) => !hidden.current.has(t.id));
      setTasks((prev) => keepIfSame(prev, shown));
      setRepos((prev) => keepIfSame(prev, rs, (m) => [...m]));
      setStatus("ready");
    } catch (err) {
      if (!ctl.signal.aborted) setStatus("error");
      if (!(err instanceof DOMException)) console.warn("Now feed load failed", err);
    }
  }, [workspaceId]);

  usePolling(load, Boolean(workspaceId));

  // Hides the task until the call settles, so the row leaves at once, then reloads.
  const optimistic = useCallback(
    (act: (task: NowTask) => Promise<void>) => async (task: NowTask) => {
      // 1 action per task at a time, so a 2nd one settling cannot unhide a row the 1st still holds.
      if (hidden.current.has(task.id)) return;
      hidden.current.add(task.id);
      setTasks((prev) => prev.filter((t) => t.id !== task.id));
      try {
        await act(task);
      } finally {
        hidden.current.delete(task.id);
        void load();
      }
    },
    [load],
  );
  const done = useMemo(() => optimistic(markTaskDone), [optimistic]);
  const start = useMemo(() => optimistic(startTask), [optimistic]);
  const archive = useMemo(() => optimistic(archiveNowTask), [optimistic]);

  const reply = useCallback(
    async (task: NowTask, text: string) => {
      await sendReply(task, text);
      void load();
    },
    [load],
  );

  return {
    workspaceId,
    tasks,
    repos,
    status,
    refresh: () => void load(),
    done,
    start,
    archive,
    reply,
  };
}
