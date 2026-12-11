/**
 * Keeps the Now screen's task list fresh: polls every 4 s while the page is visible, every 30 s
 * while hidden, refetches on focus, and exposes optimistic Done, Start and Archive actions and Reply.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppStore } from "@/components/state-provider";
import {
  archiveNowTask,
  fetchNowTasks,
  fetchRepoNames,
  markTaskDone,
  sendReply,
  startTask,
} from "@/lib/now/now-api";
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
  start: (task: NowTask) => Promise<void>;
  archive: (task: NowTask) => Promise<void>;
  reply: (task: NowTask, text: string) => Promise<void>;
};

/**
 * Schedules repeated loads at a visibility-dependent interval and reloads on focus. Each restart
 * bumps a generation so an older loop stops instead of running beside the new one.
 */
function usePolling(load: () => Promise<void>, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let gen = 0;
    const tick = async (mine: number) => {
      await load();
      if (mine !== gen) return;
      timer = setTimeout(() => void tick(mine), document.hidden ? HIDDEN_POLL_MS : VISIBLE_POLL_MS);
    };
    const restart = () => {
      clearTimeout(timer);
      void tick(++gen);
    };
    const onWake = () => {
      if (!document.hidden) restart();
    };
    restart();
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    return () => {
      gen++;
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
      setTasks(ts.filter((t) => !hidden.current.has(t.id)));
      setRepos(rs);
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
