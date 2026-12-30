/**
 * API calls for the Now screen: reads every task with its live summary, the repository names, an agent's last report,
 * and runs the inline actions (send a reply, mark a task done, start or archive a Backlog task).
 */
import { fetchJson } from "@/lib/api/client";
import { archiveTask } from "@/lib/api/domains/kanban-api";
import { queueMessage } from "@/lib/api/domains/queue-api";
import { generateUUID } from "@/lib/uuid";
import type { WorkflowStep } from "@/lib/types/http";
import type { Report } from "./asks";
import type { NowTask } from "./now-feed";

type SidebarQueryPage = {
  has_next: boolean;
  entries: Array<{ kind: string; task?: NowTask }>;
};

const MAX_PAGES = 5;
const PAGE_SIZE = 100;
const JSON_HEADERS = { "Content-Type": "application/json" };

/**
 * Reads all tasks of a workspace through the sidebar query, up to 5 pages of 100.
 */
export async function fetchNowTasks(workspaceId: string, signal?: AbortSignal): Promise<NowTask[]> {
  const tasks: NowTask[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await fetchJson<SidebarQueryPage>(
      `/api/v1/workspaces/${workspaceId}/sidebar/query`,
      {
        init: {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ page, page_size: PAGE_SIZE }),
          signal,
        },
      },
    );
    for (const e of res.entries) if (e.kind === "task" && e.task) tasks.push(e.task);
    if (!res.has_next) break;
  }
  return tasks;
}

/**
 * Reads the workspace's repositories as an id-to-name map.
 */
export async function fetchRepoNames(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<Map<string, string>> {
  const res = await fetchJson<{ repositories: Array<{ id: string; name: string }> }>(
    `/api/v1/workspaces/${workspaceId}/repositories`,
    { init: { signal } },
  );
  return new Map((res.repositories ?? []).map((r) => [r.id, r.name]));
}

const stepsCache = new Map<string, WorkflowStep[]>();

/**
 * Reads a workflow's steps in board order, cached per workflow.
 */
async function workflowSteps(workflowId: string): Promise<WorkflowStep[]> {
  const hit = stepsCache.get(workflowId);
  if (hit) return hit;
  const res = await fetchJson<{ steps?: WorkflowStep[] } | WorkflowStep[]>(
    `/api/v1/workflows/${workflowId}/workflow/steps`,
  );
  const steps = (Array.isArray(res) ? res : (res.steps ?? []))
    .slice()
    .sort((a, b) => a.position - b.position);
  if (!steps.length) throw new Error("This workflow has no steps");
  stepsCache.set(workflowId, steps);
  return steps;
}

/**
 * Moves a task to the given step of its workflow.
 */
async function moveTask(task: NowTask, stepId: string): Promise<void> {
  await fetchJson(`/api/v1/tasks/${task.id}/move`, {
    init: {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ workflow_id: task.workflow_id, workflow_step_id: stepId }),
    },
  });
}

/**
 * Moves a task to its workflow's Done step (the one named "Done", else the last).
 */
export async function markTaskDone(task: NowTask): Promise<void> {
  const steps = await workflowSteps(task.workflow_id);
  const step = steps.find((s) => s.name.trim().toLowerCase() === "done") ?? steps[steps.length - 1];
  await moveTask(task, step.id);
}

/**
 * Returns the step a Start moves a task to: the first step after its current one whose entry starts the agent, or
 * null when no later step does (then Start would only move the card).
 */
export function startStep(steps: WorkflowStep[], currentStepId: string): WorkflowStep | null {
  const at = steps.findIndex((s) => s.id === currentStepId);
  const starts = (s: WorkflowStep) =>
    (s.events?.on_enter ?? []).some((a) => a.type === "auto_start_agent");
  return steps.slice(at + 1).find(starts) ?? null;
}

/**
 * Starts a Backlog task by moving it to the step that starts its agent (see startStep).
 */
export async function startTask(task: NowTask): Promise<void> {
  const step = startStep(await workflowSteps(task.workflow_id), task.workflow_step_id);
  if (!step) throw new Error("No later step in this workflow starts an agent");
  await moveTask(task, step.id);
}

/**
 * Archives a task; the board's archive view can bring it back.
 */
export async function archiveNowTask(task: NowTask): Promise<void> {
  await archiveTask(task.id);
}

/**
 * Sends a reply to the task's primary session through the prompt queue, which runs it
 * as soon as the agent is idle.
 */
export async function sendReply(task: NowTask, content: string): Promise<void> {
  const sessionId = task.primary_session_id;
  if (!sessionId) throw new Error("This task has no session to reply to");
  const res = await fetchJson<{
    session?: { queue_incarnation_id: string };
    queue_incarnation_id?: string;
  }>(`/api/v1/task-sessions/${sessionId}`);
  const incarnation = res.session?.queue_incarnation_id ?? res.queue_incarnation_id;
  if (!incarnation) throw new Error("Could not read the session's queue");
  await queueMessage({
    session_id: sessionId,
    session_incarnation_id: incarnation,
    task_id: task.id,
    content,
    client_queue_id: generateUUID(),
  });
}

/** 1 chat message as the Now screen's peek shows it. */
export type PeekMessage = {
  id: string;
  author_type: string;
  type: string;
  content: string;
  created_at: string;
};

type MessagePage = { messages?: PeekMessage[] };

/**
 * Reads the conversation part of a session's newest messages (the agent's replies and the user's messages, without
 * tool calls), oldest first.
 */
export async function fetchRecentChat(
  sessionId: string,
  signal?: AbortSignal,
  limit = 60,
): Promise<PeekMessage[]> {
  const res = await fetchJson<MessagePage>(
    `/api/v1/task-sessions/${sessionId}/messages?limit=${limit}&sort=desc`,
    {
      init: { signal },
    },
  );
  return (res.messages ?? []).filter((m) => m.type === "message" && m.content.trim()).reverse();
}

/**
 * Reads the agent's newest chat reply in a session (its final report when the task is in review) and whether the
 * user wrote after it, or null when the last 30 messages hold no reply.
 */
export async function fetchLastReport(
  sessionId: string,
  signal?: AbortSignal,
): Promise<Report | null> {
  const chat = await fetchRecentChat(sessionId, signal, 30);
  const at = chat.findLastIndex((m) => m.author_type === "agent");
  if (at < 0) return null;
  const { id, content, created_at: createdAt } = chat[at];
  return { id, content, createdAt, answered: at < chat.length - 1 };
}
