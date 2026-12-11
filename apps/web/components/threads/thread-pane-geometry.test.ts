import { describe, expect, it } from "vitest";
import { fitShares, shiftShare } from "./thread-grid-tracks";
import { nearestPane } from "./thread-pane-controls";

const rect = (left: number, top: number, width = 100, height = 100) =>
  ({ left, top, width, height }) as DOMRect;

describe("pane geometry", () => {
  it("moves share between 2 tracks and stops at the floor", () => {
    expect(shiftShare([1, 1, 1], 0, 0.5, 0.25)).toEqual([1.5, 0.5, 1]);
    expect(shiftShare([1, 1], 0, 5, 0.25)).toEqual([1.75, 0.25]);
    expect(shiftShare([1, 1], 0, -5, 0.25)).toEqual([0.25, 1.75]);
  });

  it("evens saved shares that would squeeze a track below its floor", () => {
    expect(fitShares([3, 1], 1212, 360)).toEqual([1, 1]);
    expect(fitShares([2, 1], 1212, 360)).toEqual([2, 1]);
    expect(fitShares([3, 1], 600, 360)).toEqual([3, 1]);
  });

  it("picks the nearest pane in a direction on a 2x2 grid", () => {
    const panes = [
      { id: "b", rect: rect(110, 0) },
      { id: "c", rect: rect(0, 110) },
      { id: "d", rect: rect(110, 110) },
    ];
    const a = rect(0, 0);
    expect(nearestPane(a, panes, [1, 0])).toBe("b");
    expect(nearestPane(a, panes, [0, 1])).toBe("c");
    expect(nearestPane(a, panes, [-1, 0])).toBeNull();
  });
});
