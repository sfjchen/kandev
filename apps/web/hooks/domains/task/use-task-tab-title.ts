/**
 * Shows the open task's agent status in the browser tab title, e.g. "Working · Fix login · Kandev" or
 * "Needs input · Fix login · Kandev", so a background tab tells the user when to come back.
 */
import { useEffect, useRef } from "react";
import { useAppStore } from "@/components/state-provider";
import { useTaskStatusSummary } from "@/hooks/domains/task/use-task-status-summary";
import { useSessionPendingInput } from "@/hooks/use-task-pending-input";
import { isSessionWorking } from "@/lib/session-working";
import type { Task, TaskSession } from "@/lib/types/http";
import type { TaskStatusSummary } from "@/lib/types/task-status-summary";

export type TabStatus = "Working" | "Needs input" | null;

/**
 * Picks the tab status across the task, not only the session in view: a pending question or permission needs
 * input, then any running session is working, then a viewed session whose turn ended waiting for a reply needs
 * input; anything else shows no status.
 */
export function tabStatus(
  session: Pick<TaskSession, "state" | "foreground_activity"> | null | undefined,
  pending: boolean,
  summary?: Pick<TaskStatusSummary, "pending_action" | "has_running_session"> | null,
): TabStatus {
  if (pending || summary?.pending_action) return "Needs input";
  if (isSessionWorking(session) || summary?.has_running_session) return "Working";
  return session?.state === "WAITING_FOR_INPUT" ? "Needs input" : null;
}

/**
 * Formats the tab title from the status, task title and the page's base title (e.g. "Kandev", or the configured
 * prefix plus "Kandev").
 */
export function taskTabTitle(status: TabStatus, title: string | undefined, base: string): string {
  return [status, title?.trim(), base].filter(Boolean).join(" · ");
}

/**
 * Keeps the tab title in sync with the task and its viewed session, and restores the previous title on leaving
 * the page.
 */
export function useTaskTabTitle(task: Task | null, sessionId: string | null | undefined): void {
  const session = useAppStore((s) => (sessionId ? s.taskSessions.items[sessionId] : undefined));
  const pending = useSessionPendingInput(sessionId);
  const summary = useTaskStatusSummary(task?.id, task?.status_summary);
  const status = tabStatus(session, pending.clarification || pending.permission, summary);
  const title = task?.title;
  const base = useRef<string | null>(null);
  useEffect(() => {
    base.current = document.title;
    return () => {
      document.title = base.current ?? document.title;
    };
  }, []);
  useEffect(() => {
    document.title = taskTabTitle(status, title, base.current ?? "Kandev");
  }, [status, title]);
}
