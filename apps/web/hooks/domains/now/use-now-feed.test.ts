/**
 * Tests the Now feed's reload schedule: a 30 s fallback while quiet, a reload within 4 s of a task event,
 * and unchanged reloads that keep the same task list.
 */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const handlers = new Map<string, () => void>();
const fetchNowTasks = vi.fn();
const fetchRepoNames = vi.fn();

vi.mock("@/components/state-provider", () => ({
  useAppStore: (sel: (s: unknown) => unknown) =>
    sel({ workspaces: { activeId: "ws" }, connection: { status: "connected" } }),
}));
vi.mock("@/lib/ws/connection", () => ({
  getWebSocketClient: () => ({
    on: (action: string, fn: () => void) => {
      handlers.set(action, fn);
      return () => handlers.delete(action);
    },
  }),
}));
vi.mock("@/lib/now/now-api", () => ({
  fetchNowTasks: (...a: unknown[]) => fetchNowTasks(...a),
  fetchRepoNames: (...a: unknown[]) => fetchRepoNames(...a),
  archiveNowTask: vi.fn(),
  markTaskDone: vi.fn(),
  sendReply: vi.fn(),
  startTask: vi.fn(),
}));

const { useNowFeed } = await import("./use-now-feed");

/**
 * Advances fake time and flushes the loads it starts.
 */
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  handlers.clear();
  fetchNowTasks.mockImplementation(async () => [{ id: "t1", title: "A" }]);
  fetchRepoNames.mockResolvedValue(new Map([["r1", "repo"]]));
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("useNowFeed reload schedule", () => {
  it("reloads only every 30 s while no task event arrives", async () => {
    const { unmount } = renderHook(() => useNowFeed());
    await advance(0);
    expect(fetchNowTasks).toHaveBeenCalledTimes(1);

    await advance(29_000);
    expect(fetchNowTasks).toHaveBeenCalledTimes(1);
    await advance(1_000);
    expect(fetchNowTasks).toHaveBeenCalledTimes(2);
    unmount();
  });

  it("reloads within 4 s of a task event, once for a burst", async () => {
    const { unmount } = renderHook(() => useNowFeed());
    await advance(0);
    await advance(1_000);

    handlers.get("task.status_summary.updated")?.();
    handlers.get("session.state_changed")?.();
    await advance(2_999);
    expect(fetchNowTasks).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(fetchNowTasks).toHaveBeenCalledTimes(2);
    await advance(10_000);
    expect(fetchNowTasks).toHaveBeenCalledTimes(2);
    unmount();
  });

  it("keeps 1 reload loop when focus restarts it during a load", async () => {
    const { unmount } = renderHook(() => useNowFeed());
    await advance(0);
    const finish: Array<() => void> = [];
    const slow = () =>
      new Promise((resolve) => finish.push(() => resolve([{ id: "t1", title: "A" }])));
    fetchNowTasks.mockImplementationOnce(slow).mockImplementationOnce(slow);
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("focus"));
    await advance(0);
    finish[0]();
    await advance(0);
    handlers.get("task.updated")?.();
    finish[1]();
    await advance(4_000);
    const settled = fetchNowTasks.mock.calls.length;

    await advance(29_000);
    expect(fetchNowTasks).toHaveBeenCalledTimes(settled);
    await advance(1_000);
    expect(fetchNowTasks).toHaveBeenCalledTimes(settled + 1);
    unmount();
  });

  it("keeps the same task list when a reload returns the same tasks", async () => {
    const { result, unmount } = renderHook(() => useNowFeed());
    await advance(0);
    const first = result.current.tasks;
    const repos = result.current.repos;

    await advance(30_000);
    expect(fetchNowTasks).toHaveBeenCalledTimes(2);
    expect(result.current.tasks).toBe(first);
    expect(result.current.repos).toBe(repos);
    unmount();
  });
});
