/**
 * Tests the grouping of repeated runs in the review list.
 */
import { expect, it } from "vitest";
import type { NowItem } from "./now-feed";
import { groupRepeats } from "./repeats";

/** Builds a review item. */
const item = (id: string, title: string, day: number, more: object = {}, repoId = "r") =>
  ({ task: { id, title, state: "REVIEW", ...more }, repoId, since: `2026-12-${day}` }) as NowItem;

it("leads with the newest run, keeps list order and every task exactly once", () => {
  const items = [
    item("a", "Sync", 10),
    item("b", "Other", 12),
    item("c", "sync ", 14),
    item("d", "Sync", 11, {}, "r2"),
    item("e", "Sync", 12),
  ];
  const got = groupRepeats(items).map((g) => [g.lead.task.id, ...g.earlier.map((i) => i.task.id)]);
  expect(got).toEqual([["c", "e", "a"], ["b"], ["d"]]);
});

it("never folds away a task that waits for a reply", () => {
  const waits = { state: "WAITING_FOR_INPUT" };
  expect(groupRepeats([item("a", "X", 10, waits), item("b", "X", 11)])).toHaveLength(2);
});
