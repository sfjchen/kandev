/**
 * Keeps the Now screen's task list fresh: polls every 4 s while the page is visible, every 30 s
 * while hidden, refetches on focus, and exposes optimistic Done and Reply actions.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useAppStore } from "@/components/state-provider";
import { fetchNowTasks, fetchRepoNames, markTaskDone, sendReply } from "@/lib/now/now-api";
import type { NowTask } from "@/lib/now/now-feed";

const VISIBLE_POLL_MS = 4_000;
const HIDDEN_POLL_MS = 30_000;

export type NowFeedState = {
  workspaceId: string | null;
  tasks: NowTask[];
  repos: Map<string, string>;
  status: "loading" | "ready" | "error";
  refresh: () => void;
  done: (task: NowTask) => Promise<void>;
  reply: (task: NowTask, text: string) => Promise<void>;
};

/**
 * Schedules repeated loads at a visibility-dependent interval and reloads on focus.
 */
function usePolling(load: () => Promise<void>, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const tick = async () => {
      await load();
      if (stopped) return;
      timer = setTimeout(tick, document.hidden ? HIDDEN_POLL_MS : VISIBLE_POLL_MS);
    };
    const onWake = () => {
      if (document.hidden) return;
      clearTimeout(timer);
      void tick();
    };
    void tick();
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
    };
  }, [load, enabled]);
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

  const load = useCallback(async () => {
    if (!workspaceId) return;
    inFlight.current?.abort();
    const ctl = new AbortController();
    inFlight.current = ctl;
    try {
      const [ts, rs] = await Promise.all([
        fetchNowTasks(workspaceId, ctl.signal),
        fetchRepoNames(workspaceId, ctl.signal),
      ]);
      if (ctl.signal.aborted) return;
      setTasks(ts.filter((t) => !hidden.current.has(t.id)));
      setRepos(rs);
      setStatus("ready");
    } catch (err) {
      if (!ctl.signal.aborted) setStatus((prev) => (prev === "ready" ? prev : "error"));
      if (!(err instanceof DOMException)) console.warn("Now feed load failed", err);
    }
  }, [workspaceId]);

  usePolling(load, Boolean(workspaceId));

  const done = useCallback(
    async (task: NowTask) => {
      hidden.current.add(task.id);
      setTasks((prev) => prev.filter((t) => t.id !== task.id));
      try {
        await markTaskDone(task);
      } finally {
        hidden.current.delete(task.id);
        void load();
      }
    },
    [load],
  );

  const reply = useCallback(
    async (task: NowTask, text: string) => {
      await sendReply(task, text);
      void load();
    },
    [load],
  );

  return { workspaceId, tasks, repos, status, refresh: () => void load(), done, reply };
}
