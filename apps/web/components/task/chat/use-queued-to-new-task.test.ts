import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentProfileId } from "@/lib/types/ids";
import type { QueuedMessage } from "@/lib/state/slices/session/types";

const api = vi.hoisted(() => ({
  createTask: vi.fn(),
  removeQueuedEntry: vi.fn(),
  queueMessage: vi.fn(),
}));
vi.mock("@/lib/api/domains/kanban-api", () => ({ createTask: api.createTask }));
vi.mock("@/lib/api/domains/queue-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/domains/queue-api")>()),
  removeQueuedEntry: api.removeQueuedEntry,
  queueMessage: api.queueMessage,
}));

import { QueueEntryNotFoundError } from "@/lib/api/domains/queue-api";
import { buildQueuedTaskPayload, moveQueuedEntryToTask } from "./use-queued-to-new-task";

const PROMPT = "fix the login page";

const task = {
  id: "t1",
  workspaceId: "ws1",
  workflowId: "wf1",
  primaryExecutorProfileId: "ep1",
  repositories: [{ id: "tr1", repository_id: "r1", base_branch: "jon", position: 0 }],
};

describe("buildQueuedTaskPayload", () => {
  it("copies the source task's repo and workflow and the session's profiles into a top-level task", () => {
    const payload = buildQueuedTaskPayload(
      {
        content: PROMPT,
        plan_mode: false,
        attachments: [{ type: "image", mime_type: "image/png", data: "x", comment_id: "c1" }],
      },
      task,
      { agent_profile_id: "dynamic" as AgentProfileId, executor_profile_id: "ep-session" },
      null,
    );
    expect(payload).toEqual({
      workspace_id: "ws1",
      workflow_id: "wf1",
      auto_title: true,
      description: PROMPT,
      repositories: [{ repository_id: "r1", base_branch: "jon" }],
      start_agent: true,
      plan_mode: undefined,
      agent_profile_id: "dynamic",
      executor_profile_id: "ep-session",
      attachments: [{ type: "image", mime_type: "image/png", data: "x" }],
    });
    expect(payload).not.toHaveProperty("parent_id");
  });

  it("returns null without a workflow or with an empty prompt", () => {
    const entry = { content: "x", plan_mode: false };
    expect(buildQueuedTaskPayload(entry, { ...task, workflowId: "" }, null, "ws")).toBeNull();
    expect(buildQueuedTaskPayload({ ...entry, content: "  " }, task, null, "ws")).toBeNull();
  });
});

describe("moveQueuedEntryToTask", () => {
  const identity = { task_id: "t1", session_id: "s1", session_incarnation_id: "inc" };
  const entry = {
    id: "q1",
    session_id: "s1",
    task_id: "t1",
    content: PROMPT,
    plan_mode: false,
    queued_at: "",
  } as QueuedMessage;
  const payload = buildQueuedTaskPayload(entry, task, null, null)!;

  beforeEach(() => vi.resetAllMocks());

  it("claims the entry before creating the task", async () => {
    api.removeQueuedEntry.mockResolvedValue({ entry_id: "q1" });
    api.createTask.mockResolvedValue({ id: "new" });
    await expect(moveQueuedEntryToTask(entry, identity, payload)).resolves.toEqual({ id: "new" });
    expect(api.removeQueuedEntry).toHaveBeenCalledWith({ ...identity, entry_id: "q1" });
    expect(api.removeQueuedEntry.mock.invocationCallOrder[0]).toBeLessThan(
      api.createTask.mock.invocationCallOrder[0],
    );
  });

  it("creates no task when the session already sent or merged the entry", async () => {
    api.removeQueuedEntry.mockRejectedValue(new QueueEntryNotFoundError());
    await expect(moveQueuedEntryToTask(entry, identity, payload)).rejects.toBeInstanceOf(
      QueueEntryNotFoundError,
    );
    expect(api.createTask).not.toHaveBeenCalled();
  });

  it("puts the prompt back in the queue when task creation fails", async () => {
    api.removeQueuedEntry.mockResolvedValue({ entry_id: "q1" });
    api.createTask.mockRejectedValue(new Error("boom"));
    await expect(moveQueuedEntryToTask(entry, identity, payload)).rejects.toThrow("boom");
    expect(api.queueMessage).toHaveBeenCalledWith(
      expect.objectContaining({ ...identity, content: PROMPT }),
    );
  });
});
