/**
 * Tests the Now header's pending counts, their line, dismissal in the feed and pruning of dismissals.
 */
import { describe, expect, it } from "vitest";
import { buildNowFeed, classifyTask, dismissKey, pruneDismissed, type NowTask } from "./now-feed";
import { pendingCounts, pendingLine } from "./pending";

const T0 = "2026-12-01T10:00:00Z";

/**
 * Builds a task with sensible defaults and the given overrides.
 */
function task(over: Partial<NowTask>): NowTask {
  return {
    id: "t",
    title: "Task",
    state: "IN_PROGRESS",
    workflow_id: "w",
    workflow_step_id: "s",
    updated_at: T0,
    ...over,
  };
}

const err = {
  revision: 1,
  updated_at: T0,
  active_error: { stamp: "x", occurred_at: T0, preview: "boom" },
};
const wait = (deadline: string) => ({
  revision: 1,
  updated_at: T0,
  quota_wait: { session_id: "s", reason: "quota_limited" as const, deadline },
});
const TASKS = [
  task({ id: "q", primary_session_pending_action: "clarification" }),
  task({ id: "f", status_summary: err }),
  task({ id: "r", primary_session_state: "RUNNING" }),
  task({ id: "w1", status_summary: wait("2026-12-01T14:00:00Z") }),
  task({
    id: "w2",
    status_summary: { ...wait("2026-12-01T12:30:00Z"), active_error: err.active_error },
  }),
];

describe("pendingCounts", () => {
  it("splits needs-you from cut off and adds running jobs to on track with the first retry", () => {
    const c = pendingCounts(buildNowFeed(TASKS), {
      stuck: [{ what: "ljob a", why: "quiet" }],
      running: ["b"],
    });
    expect(c).toMatchObject({ needYou: 1, cutOff: 1, stuck: 1, onTrack: 4, review: 0 });
    expect(c.next).toBe(Date.parse("2026-12-01T12:30:00Z"));
  });

  it("leaves out zero groups and the next time when nothing waits on a limit", () => {
    const line = pendingLine({
      needYou: 2,
      cutOff: 0,
      stuck: 1,
      onTrack: 3,
      review: 0,
      next: null,
    });
    expect(line).toBe("2 need you · 1 job stuck · 3 on track");
  });
});

describe("dismissal", () => {
  it("hides a dismissed row until its band, reason or state mark changes", () => {
    const key = dismissKey(classifyTask(TASKS[0]));
    const feed = buildNowFeed(TASKS, null, { q: key });
    expect(feed.needs.map((i) => i.task.id)).toEqual(["f"]);
    expect(feed.dismissedCount).toBe(1);
    expect(
      buildNowFeed(TASKS, null, { q: "needs:question:2026-11-01T00:00:00Z" }).needs,
    ).toHaveLength(2);
  });

  it("brings back a dismissed running row that starts asking for permission at the same state start", () => {
    const running = task({ id: "r", primary_session_state: "RUNNING" });
    const asking = task({
      id: "r",
      primary_session_state: "RUNNING",
      primary_session_pending_action: "permission",
    });
    const d = { r: dismissKey(classifyTask(running)) };
    expect(buildNowFeed([running], null, d).running).toHaveLength(0);
    expect(buildNowFeed([asking], null, d).needs).toHaveLength(1);
  });

  it("keeps a running row hidden while its activity moves", () => {
    const at = (t: string) =>
      task({
        id: "r",
        primary_session_id: "s1",
        primary_session_state: "RUNNING",
        status_summary: { revision: 1, updated_at: t, last_activity_at: t },
      });
    const d = { r: dismissKey(classifyTask(at(T0))) };
    expect(buildNowFeed([at("2026-12-01T11:00:00Z")], null, d).running).toHaveLength(0);
  });

  it("drops a dismissal once its task changes state, so a round trip does not re-hide it", () => {
    const running = task({ id: "r", primary_session_state: "RUNNING" });
    const asking = { ...running, primary_session_pending_action: "permission" as const };
    const d = { r: dismissKey(classifyTask(running)), gone: "x" };
    expect(pruneDismissed(d, [asking])).toEqual({ gone: "x" });
    expect(pruneDismissed(d, [running], true)).toEqual({ r: d.r });
  });

  it("brings back a dismissed question when the agent asks again in the same session", () => {
    const ask = (t: string) =>
      task({
        id: "q",
        primary_session_id: "s1",
        primary_session_pending_action: "clarification",
        status_summary: { revision: 1, updated_at: t, last_activity_at: t },
      });
    const d = { q: dismissKey(classifyTask(ask(T0))) };
    expect(buildNowFeed([ask(T0)], null, d).needs).toHaveLength(0);
    expect(buildNowFeed([ask("2026-12-01T11:00:00Z")], null, d).needs).toHaveLength(1);
  });
});
