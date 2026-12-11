/**
 * Tests that the Now task read pages through the sidebar query with the page in the body.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchJson = vi.fn();
vi.mock("@/lib/api/client", () => ({ fetchJson: (...a: unknown[]) => fetchJson(...a) }));
vi.mock("@/lib/api/domains/queue-api", () => ({ queueMessage: vi.fn() }));

const { fetchNowTasks } = await import("./now-api");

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
