/**
 * Tests the Now feed's classification, ordering and repo counts.
 */
import { describe, expect, it } from "vitest";
import {
  buildNowFeed,
  classifyTask,
  countByRepo,
  nextNeeds,
  shortAge,
  type NowTask,
} from "./now-feed";

const T0 = "2026-12-01T10:00:00Z";

/**
 * Builds a task with sensible defaults and the given overrides.
 */
function task(over: Partial<NowTask>): NowTask {
  return {
    id: over.id ?? "t1",
    title: "Task",
    state: "IN_PROGRESS",
    workflow_id: "w",
    workflow_step_id: "s",
    updated_at: T0,
    session_count: 1,
    repositories: [{ repository_id: "r1" }],
    ...over,
  };
}

describe("classifyTask", () => {
  it("puts permission and clarification requests in needs-you", () => {
    expect(classifyTask(task({ primary_session_pending_action: "permission" })).reason).toBe(
      "approval",
    );
    expect(classifyTask(task({ task_pending_action: "clarification" })).reason).toBe("question");
  });

  it("treats errors as failed with the error preview", () => {
    const item = classifyTask(
      task({
        status_summary: {
          revision: 1,
          updated_at: T0,
          active_error: { stamp: "x", occurred_at: T0, preview: "boom" },
        },
      }),
    );
    expect(item).toMatchObject({ bucket: "needs", reason: "failed", preview: "boom" });
  });

  it("marks live sessions running and quota waits as limit", () => {
    expect(classifyTask(task({ primary_session_state: "RUNNING" })).bucket).toBe("running");
    const quota = classifyTask(
      task({
        status_summary: {
          revision: 1,
          updated_at: T0,
          quota_wait: {
            session_id: "s",
            reason: "quota_limited",
            deadline: "2026-12-01T12:00:00Z",
          },
        },
      }),
    );
    expect(quota.reason).toBe("quota");
  });

  it("prefers live work over a stale error and flags failed or blocked tasks", () => {
    const stale = {
      revision: 1,
      updated_at: T0,
      turn_error: { stamp: "x", occurred_at: T0, preview: "old" },
    };
    expect(
      classifyTask(task({ primary_session_state: "RUNNING", status_summary: stale })).bucket,
    ).toBe("running");
    expect(classifyTask(task({ state: "FAILED", session_count: 0 })).reason).toBe("failed");
    expect(classifyTask(task({ state: "BLOCKED" })).reason).toBe("blocked");
  });

  it("sends finished work to review and backlog or done to rest", () => {
    expect(
      classifyTask(task({ state: "REVIEW", primary_session_state: "WAITING_FOR_INPUT" })).bucket,
    ).toBe("review");
    expect(classifyTask(task({ state: "TODO", session_count: 0 })).bucket).toBe("rest");
    expect(classifyTask(task({ state: "COMPLETED" })).bucket).toBe("rest");
  });
});

describe("buildNowFeed", () => {
  it("sorts needs-you oldest first and filters by repo", () => {
    const tasks = [
      task({ id: "new", task_pending_action: "clarification", updated_at: "2026-12-01T11:00:00Z" }),
      task({ id: "old", task_pending_action: "clarification", updated_at: "2026-12-01T09:00:00Z" }),
      task({
        id: "other",
        task_pending_action: "permission",
        repositories: [{ repository_id: "r2" }],
      }),
      task({ id: "todo", state: "TODO", session_count: 0 }),
      task({ id: "done", state: "COMPLETED", session_count: 1 }),
    ];
    const feed = buildNowFeed(tasks);
    expect(feed.needs.map((i) => i.task.id)).toEqual(["old", "other", "new"]);
    expect(feed.backlog.map((i) => i.task.id)).toEqual(["todo"]);
    expect(feed.restCount).toBe(1);
    expect(buildNowFeed(tasks, "r2").needs.map((i) => i.task.id)).toEqual(["other"]);
    expect(countByRepo(tasks).get("r1")).toEqual({ active: 2, needs: 2 });
  });

  it("moves a reply on to the next answerable needs-you row, skipping approvals and wrapping", () => {
    const ask = (id: string, at: string) =>
      task({ id, primary_session_id: "s", task_pending_action: "clarification", updated_at: at });
    const tasks = [
      ask("a", "2026-12-01T09:00:00Z"),
      task({
        id: "p",
        primary_session_id: "s",
        task_pending_action: "permission",
        updated_at: "2026-12-01T10:00:00Z",
      }),
      ask("b", "2026-12-01T11:00:00Z"),
    ];
    const needs = buildNowFeed(tasks).needs;
    expect(nextNeeds(needs, "a")?.task.id).toBe("b");
    expect(nextNeeds(needs, "b")?.task.id).toBe("a");
    expect(nextNeeds(needs.slice(0, 2), "a")).toBeNull();
  });
});

describe("shortAge", () => {
  it("formats minutes, hours and days", () => {
    const now = Date.parse("2026-12-03T10:00:00Z");
    expect(shortAge("2026-12-03T09:59:30Z", now)).toBe("now");
    expect(shortAge("2026-12-03T09:45:00Z", now)).toBe("15m");
    expect(shortAge("2026-12-03T07:00:00Z", now)).toBe("3h");
    expect(shortAge("2026-12-01T09:00:00Z", now)).toBe("2d");
  });
});
