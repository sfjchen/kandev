"use client";

/**
 * Redirects a queued prompt that is unrelated to the busy session into its own
 * task, so it runs in parallel with a clean context instead of merging into
 * the current turn.
 */

import { useCallback, useRef } from "react";
import { useAppStore } from "@/components/state-provider";
import { createTask } from "@/lib/api/domains/kanban-api";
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
  "id" | "workspaceId" | "workflowId" | "repositories" | "primaryExecutorProfileId"
>;

/**
 * Builds the create-task payload that turns a queued prompt into its own
 * top-level task on the source task's workflow, repositories, agent profile and
 * executor profile. Returns null when the source task lacks a workspace or
 * workflow, or the prompt is empty.
 */
export function buildQueuedTaskPayload(
  entry: Pick<QueuedMessage, "content" | "plan_mode" | "attachments">,
  task: SourceTask,
  session: Pick<TaskSession, "agent_profile_id"> | null,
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
    executor_profile_id: task.primaryExecutorProfileId || undefined,
    attachments: entry.attachments?.map(({ comment_id: _c, ...a }) => a),
  };
}

/**
 * Returns a handler that starts a queued user prompt as a new task with the
 * same repo, workflow and profiles, then removes it from this session's queue.
 * The user stays in the current chat; a toast links to the new task.
 * Returns undefined for entries the user did not author.
 */
export function useQueuedToNewTask(entry: QueuedMessage, removeEntry: () => void | Promise<void>) {
  const task = useAppStore(
    (s) => s.taskOverview.byId[entry.task_id] ?? s.kanban.tasks.find((x) => x.id === entry.task_id),
  );
  const session = useAppStore((s) => s.taskSessions.items[entry.session_id] ?? null);
  const activeWorkspaceId = useAppStore((s) => s.workspaces.activeId);
  const router = useRouter();
  const busy = useRef(false);

  const handler = useCallback(async () => {
    if (busy.current || !task) return;
    const payload = buildQueuedTaskPayload(entry, task, session, activeWorkspaceId);
    if (!payload) return;
    busy.current = true;
    try {
      const created = await createTask(payload);
      await removeEntry();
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
      toast.error(t("chat:failedToMoveQueuedToNewTask"), {
        description: error instanceof Error ? error.message : t("common:unknownError"),
      });
    } finally {
      busy.current = false;
    }
  }, [activeWorkspaceId, entry, removeEntry, router, session, task]);

  return entry.queued_by === "user" && task ? handler : undefined;
}
