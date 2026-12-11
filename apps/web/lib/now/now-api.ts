/**
 * API calls for the Now screen: reads every task with its live summary, the repository names, an agent's last report,
 * and runs the 2 inline actions (send a reply, mark a task done).
 */
import { fetchJson } from "@/lib/api/client";
import { queueMessage } from "@/lib/api/domains/queue-api";
import { generateUUID } from "@/lib/uuid";
import type { WorkflowStep } from "@/lib/types/http";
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

const doneStepCache = new Map<string, string>();

/**
 * Finds the workflow's final step, preferring one named "Done", and caches it per workflow.
 */
async function doneStepId(workflowId: string): Promise<string> {
  const hit = doneStepCache.get(workflowId);
  if (hit) return hit;
  const res = await fetchJson<{ steps?: WorkflowStep[] } | WorkflowStep[]>(
    `/api/v1/workflows/${workflowId}/workflow/steps`,
  );
  const steps = (Array.isArray(res) ? res : (res.steps ?? []))
    .slice()
    .sort((a, b) => a.position - b.position);
  const step = steps.find((s) => s.name.trim().toLowerCase() === "done") ?? steps[steps.length - 1];
  if (!step) throw new Error("This workflow has no steps");
  doneStepCache.set(workflowId, step.id);
  return step.id;
}

/**
 * Moves a task to its workflow's Done step.
 */
export async function markTaskDone(task: NowTask): Promise<void> {
  const stepId = await doneStepId(task.workflow_id);
  await fetchJson(`/api/v1/tasks/${task.id}/move`, {
    init: {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ workflow_id: task.workflow_id, workflow_step_id: stepId }),
    },
  });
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

type MessagePage = { messages?: Array<{ author_type: string; type: string; content: string }> };

/**
 * Reads the agent's newest chat reply in a session (its final report when the task is in review), or "" when the
 * last 30 messages hold none.
 */
export async function fetchLastReport(sessionId: string, signal?: AbortSignal): Promise<string> {
  const res = await fetchJson<MessagePage>(
    `/api/v1/task-sessions/${sessionId}/messages?limit=30&sort=desc`,
    {
      init: { signal },
    },
  );
  const hit = (res.messages ?? []).find(
    (m) => m.author_type === "agent" && m.type === "message" && m.content.trim(),
  );
  return hit?.content ?? "";
}
