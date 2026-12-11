/**
 * Tests that the Now task read pages through the sidebar query with the page in the body, and Start's step pick.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkflowStep } from "@/lib/types/http";

const fetchJson = vi.fn();
vi.mock("@/lib/api/client", () => ({ fetchJson: (...a: unknown[]) => fetchJson(...a) }));
vi.mock("@/lib/api/domains/queue-api", () => ({ queueMessage: vi.fn() }));

const { fetchNowTasks, startStep } = await import("./now-api");

/**
 * Builds a sidebar page of task entries with the given ids.
 */
function page(ids: string[], hasNext: boolean) {
  return { has_next: hasNext, entries: ids.map((id) => ({ kind: "task", task: { id } })) };
}

describe("fetchNowTasks", () => {
  beforeEach(() => fetchJson.mockReset());

  it("requests successive pages in the body until has_next is false", async () => {
    fetchJson
      .mockResolvedValueOnce(page(["a", "b"], true))
      .mockResolvedValueOnce(page(["c"], false));
    const tasks = await fetchNowTasks("ws");
    expect(tasks.map((t) => t.id)).toEqual(["a", "b", "c"]);
    const bodies = fetchJson.mock.calls.map((c) =>
      JSON.parse((c[1] as { init: { body: string } }).init.body),
    );
    expect(bodies).toEqual([
      { page: 1, page_size: 100 },
      { page: 2, page_size: 100 },
    ]);
  });
});

describe("startStep", () => {
  const step = (id: string, position: number, start = false) =>
    ({
      id,
      name: id,
      position,
      events: start ? { on_enter: [{ type: "auto_start_agent" }] } : {},
    }) as unknown as WorkflowStep;

  it("picks the first later step that starts an agent, not the next step", () => {
    const steps = [step("backlog", 0), step("triage", 1), step("build", 2, true)];
    expect(startStep(steps, "backlog")?.id).toBe("build");
  });
  it("returns null when no later step starts an agent", () => {
    expect(startStep([step("backlog", 0), step("done", 1)], "backlog")).toBeNull();
  });
});
