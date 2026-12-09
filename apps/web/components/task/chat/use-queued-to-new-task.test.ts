import { describe, expect, it } from "vitest";
import type { AgentProfileId } from "@/lib/types/ids";
import { buildQueuedTaskPayload } from "./use-queued-to-new-task";

const task = {
  id: "t1",
  workspaceId: "ws1",
  workflowId: "wf1",
  primaryExecutorProfileId: "ep1",
  repositories: [{ id: "tr1", repository_id: "r1", base_branch: "jon", position: 0 }],
};

describe("buildQueuedTaskPayload", () => {
  it("copies the source task's repo, workflow and profiles into a top-level task", () => {
    const payload = buildQueuedTaskPayload(
      {
        content: "fix the login page",
        plan_mode: false,
        attachments: [{ type: "image", mime_type: "image/png", data: "x", comment_id: "c1" }],
      },
      task,
      { agent_profile_id: "dynamic" as AgentProfileId },
      null,
    );
    expect(payload).toEqual({
      workspace_id: "ws1",
      workflow_id: "wf1",
      auto_title: true,
      description: "fix the login page",
      repositories: [{ repository_id: "r1", base_branch: "jon" }],
      start_agent: true,
      plan_mode: undefined,
      agent_profile_id: "dynamic",
      executor_profile_id: "ep1",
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
