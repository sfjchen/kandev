import { describe, expect, it } from "vitest";
import { isSwipe, rubberBand, SWIPE_ACT_PX, swipeOffset } from "./swipe";

describe("swipeOffset", () => {
  it("follows the finger up to the act point, then resists", () => {
    expect(swipeOffset(-60, true)).toBe(-60);
    expect(swipeOffset(SWIPE_ACT_PX, true)).toBe(SWIPE_ACT_PX);
    const past = swipeOffset(SWIPE_ACT_PX + 100, true);
    expect(past).toBeGreaterThan(SWIPE_ACT_PX);
    expect(past).toBeLessThan(SWIPE_ACT_PX + 40);
  });

  it("resists from the start where the row has no action", () => {
    expect(swipeOffset(0, false)).toBe(0);
    expect(swipeOffset(60, false)).toBeLessThan(30);
  });

  it("never gives more than its limit", () => {
    expect(rubberBand(10_000)).toBeLessThan(40);
  });
});

describe("isSwipe", () => {
  it("leaves taps and vertical scrolls alone", () => {
    expect(isSwipe(6, 0)).toBe(false);
    expect(isSwipe(20, 18)).toBe(false);
    expect(isSwipe(-20, 5)).toBe(true);
  });
});
