"use client";

/**
 * Redirects a queued prompt that is unrelated to the busy session into its own
 * task, so it runs in parallel with a clean context instead of merging into
 * the current turn.
 */

import { useCallback, useMemo, useRef } from "react";
import { useAppStore } from "@/components/state-provider";
import { createTask } from "@/lib/api/domains/kanban-api";
import {
  QueueEntryNotFoundError,
  queueMessage,
  removeQueuedEntry,
  type QueueSessionIdentity,
} from "@/lib/api/domains/queue-api";
import { linkToTask } from "@/lib/links";
import { useRouter } from "@/lib/routing/client-router";
import { t } from "@/lib/i18n";
import { toast } from "@/lib/toast/sonner";
import { stripSystemTags } from "@/lib/utils/system-tags";
import type { KanbanState } from "@/lib/state/slices/kanban/types";
import type { QueuedMessage } from "@/lib/state/slices/session/types";
import type { TaskSession } from "@/lib/types/http";

type SourceTask = Pick<
  KanbanState["tasks"][number],
  "workspaceId" | "workflowId" | "repositories" | "primaryExecutorProfileId"
>;
type SourceSession = Pick<TaskSession, "agent_profile_id" | "executor_profile_id"> | null;
type QueuedTaskPayload = NonNullable<ReturnType<typeof buildQueuedTaskPayload>>;

/**
 * Builds the create-task payload that turns a queued prompt into its own
 * top-level task on the source task's workflow and repositories, with the
 * source session's agent and executor profiles. Returns null when the source
 * task lacks a workspace or workflow, or the prompt has no visible text.
 */
export function buildQueuedTaskPayload(
  entry: Pick<QueuedMessage, "content" | "plan_mode" | "attachments">,
  task: SourceTask,
  session: SourceSession,
  fallbackWorkspaceId: string | null,
) {
  const description = stripSystemTags(entry.content).trim();
  const workspaceId = task.workspaceId ?? fallbackWorkspaceId;
  if (!description || !workspaceId || !task.workflowId) return null;
  return {
    workspace_id: workspaceId,
    workflow_id: task.workflowId,
    auto_title: true as const,
    description,
    repositories: (task.repositories ?? []).map((r) => ({
      repository_id: r.repository_id,
      base_branch: r.base_branch,
    })),
    start_agent: true,
    plan_mode: entry.plan_mode || undefined,
    // The logical profile, so dynamic auto-switch profiles keep switching.
    agent_profile_id: session?.agent_profile_id || undefined,
    executor_profile_id: session?.executor_profile_id || task.primaryExecutorProfileId || undefined,
    attachments: entry.attachments?.map(({ comment_id: _c, ...a }) => a),
  };
}

/**
 * Moves one queued entry into a new task. It claims the entry first by
 * removing it from the queue, so an entry the session already sent or merged
 * fails with QueueEntryNotFoundError and never runs twice. When task creation
 * fails after the claim, it puts the prompt back at the end of the queue and
 * rethrows.
 */
export async function moveQueuedEntryToTask(
  entry: QueuedMessage,
  identity: QueueSessionIdentity,
  payload: QueuedTaskPayload,
) {
  await removeQueuedEntry({ ...identity, entry_id: entry.id });
  try {
    return await createTask(payload);
  } catch (error) {
    await queueMessage({
      ...identity,
      content: entry.content,
      model: entry.model,
      plan_mode: entry.plan_mode,
      attachments: entry.attachments,
    });
    throw error;
  }
}

/**
 * Returns a handler that starts a queued user prompt as a new task with the
 * same repo, workflow and profiles, and takes it out of this session's queue.
 * The user stays in the current chat; a toast links to the new task.
 * Returns undefined for entries the user did not author or that have no text.
 */
export function useQueuedToNewTask(entry: QueuedMessage, resyncQueue: () => void | Promise<void>) {
  const task = useAppStore(
    (s) => s.taskOverview.byId[entry.task_id] ?? s.kanban.tasks.find((x) => x.id === entry.task_id),
  );
  const session = useAppStore((s) => s.taskSessions.items[entry.session_id] ?? null);
  const activeWorkspaceId = useAppStore((s) => s.workspaces.activeId);
  const router = useRouter();
  const busy = useRef(false);
  const payload = useMemo(
    () => (task ? buildQueuedTaskPayload(entry, task, session, activeWorkspaceId) : null),
    [activeWorkspaceId, entry, session, task],
  );
  const incarnationId = session?.queue_incarnation_id;

  const handler = useCallback(async () => {
    if (busy.current || !payload || !incarnationId) return;
    busy.current = true;
    const identity = {
      task_id: entry.task_id,
      session_id: entry.session_id,
      session_incarnation_id: incarnationId,
    };
    try {
      const created = await moveQueuedEntryToTask(entry, identity, payload);
      const sid = created.session_id ?? created.primary_session_id ?? undefined;
      toast.success(t("chat:queuedMovedToNewTask"), {
        action: {
          label: t("chat:openNewTask"),
          onClick: () =>
            router.push(
              linkToTask(created.id, sid ? { sessionId: sid } : undefined),
              sid ? { taskSessionActivation: { taskId: created.id, sessionId: sid } } : undefined,
            ),
        },
      });
    } catch (error) {
      const sent = error instanceof QueueEntryNotFoundError;
      toast.error(t(sent ? "chat:queuedAlreadySent" : "chat:failedToMoveQueuedToNewTask"), {
        description: sent || !(error instanceof Error) ? undefined : error.message,
      });
    } finally {
      busy.current = false;
      await resyncQueue();
    }
  }, [entry, incarnationId, payload, resyncQueue, router]);

  return entry.queued_by === "user" && payload && incarnationId ? handler : undefined;
}
