/**
 * Tests the send guard of report asks: an answer goes out once, never after the chat moved on, and never while a
 * prompt already waits in the queue.
 */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { Report } from "@/lib/now/asks";
import type { NowItem } from "@/lib/now/now-feed";

const fetchLastReport = vi.fn();
const toast = vi.fn();
vi.mock("@/lib/now/now-api", () => ({
  fetchLastReport: (...a: unknown[]) => fetchLastReport(...a),
}));
vi.mock("@/components/toast-provider", () => ({ useToast: () => ({ toast }) }));

const { useReportAsks } = await import("./use-report-asks");

const report: Report = {
  id: "m1",
  content: "Done.\n\nShould I push it?",
  createdAt: "2026-12-29T10:00:00Z",
  answered: false,
};
const reports = new Map([["t", report]]);
const YES = [{ question_id: "a1", selected_options: ["o1"] }];

/**
 * Mounts the hook on 1 review task with the given status summary.
 */
function mount(summary: object = {}) {
  const items = [
    { task: { id: "t", title: "T", primary_session_id: "s", status_summary: summary } },
  ] as unknown as NowItem[];
  const reply = vi.fn(async () => {});
  return { reply, ...renderHook(() => useReportAsks(items, reports, reply)) };
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

it("sends the answer once and settles the card across mounts", async () => {
  fetchLastReport.mockResolvedValue(report);
  const { result, reply } = mount();
  await act(() => result.current.send(result.current.decisions[0], YES));
  expect(reply).toHaveBeenCalledExactlyOnceWith(expect.anything(), "- Should I push it? → Yes");
  expect(result.current.decisions).toEqual([]);
  expect(mount().result.current.decisions).toEqual([]);
});

it("sends nothing and drops the card when the chat moved on", async () => {
  fetchLastReport.mockResolvedValue({ ...report, answered: true });
  const { result, reply } = mount();
  await act(() => result.current.send(result.current.decisions[0], YES));
  expect(reply).not.toHaveBeenCalled();
  expect(toast).toHaveBeenCalledOnce();
  expect(result.current.decisions).toEqual([]);
});

it("keeps the card when the send fails, and hides it while a prompt is queued", async () => {
  fetchLastReport.mockRejectedValue(new Error("offline"));
  const { result } = mount();
  await expect(result.current.send(result.current.decisions[0], YES)).rejects.toThrow();
  expect(result.current.decisions).toHaveLength(1);
  expect(mount({ queued_prompt_count: 1 }).result.current.decisions).toEqual([]);
});

it("shows a repeated task's asks 1 at a time, newest first, and never drops one unseen", async () => {
  const run = (id: string, title = "Checkup") =>
    ({
      task: { id, title, primary_session_id: id, status_summary: {} },
      repoId: "r",
    }) as unknown as NowItem;
  const items = [run("old"), run("new"), run("x", "Other")];
  const at = (id: string, day: number) => ({
    ...report,
    id: `m-${id}`,
    createdAt: `2026-12-${day}`,
  });
  const all = new Map([
    ["old", at("old", 20)],
    ["new", at("new", 27)],
    ["x", at("x", 21)],
  ]);
  const { result } = renderHook(() => useReportAsks(items, all, vi.fn()));
  expect(result.current.decisions.map((d) => [d.taskId, d.earlier])).toEqual([
    ["x", 0],
    ["new", 1],
  ]);
  await act(() => result.current.skip(result.current.decisions[1]));
  expect(result.current.decisions.map((d) => [d.taskId, d.earlier])).toEqual([
    ["old", 0],
    ["x", 0],
  ]);
});
