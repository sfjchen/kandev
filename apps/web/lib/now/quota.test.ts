/**
 * Tests the quota countdown, tone and window split used by the Now header.
 */
import { describe, expect, it } from "vitest";
import { countdown, pctTone, splitWindows } from "./quota";

const NOW = Date.parse("2026-12-09T12:00:00Z");

describe("countdown", () => {
  it("shows the 2 largest units", () => {
    expect(countdown("2026-12-13T02:30:00Z", NOW)).toBe("3d 14h");
    expect(countdown("2026-12-09T14:05:00Z", NOW)).toBe("2h 5m");
    expect(countdown("2026-12-09T12:45:30Z", NOW)).toBe("45m");
  });
  it("shows now for a passed or unparsable reset", () => {
    expect(countdown("2026-12-09T11:00:00Z", NOW)).toBe("now");
    expect(countdown("bad", NOW)).toBe("now");
  });
});

describe("pctTone", () => {
  it("warns from 75% and flags from 90%", () => {
    expect([pctTone(74), pctTone(75), pctTone(90)]).toEqual([null, "warning", "danger"]);
  });
});

describe("splitWindows", () => {
  it("keeps 5h and 7d as main and per-model weeklies apart", () => {
    const w = (label: string) => ({ label, pct: 1, reset_at: "" });
    const s = splitWindows([w("7d"), w("7d Fable"), w("5h")]);
    expect(s.main.map((x) => x.label)).toEqual(["7d", "5h"]);
    expect(s.models.map((x) => x.label)).toEqual(["7d Fable"]);
  });
});
