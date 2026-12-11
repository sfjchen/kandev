/**
 * Tests the conversion of Codex and Antigravity quota into accounts.
 */
import { expect, it } from "vitest";
import { vendorAccounts } from "./vendors";

it("turns left shares into used shares, drops empty windows and marks the next worker", () => {
  const accts = vendorAccounts({
    codex: { ok: true, text: "c", windows: [{ name: "5h", left: 87, reset: 1_796_973_032 }] },
    agy: {
      ok: false,
      text: "a",
      windows: [
        { name: "5h", left: null, reset: null },
        { name: "7d", left: 0, reset: 1_797_125_763 },
      ],
    },
    go: "codex",
  });
  expect(accts.map((a) => [a.name, a.next, a.short])).toEqual([
    ["Codex", true, false],
    ["agy", false, true],
  ]);
  expect(accts[0].windows[0]).toEqual({
    label: "5h",
    pct: 13,
    reset_at: "2026-12-11T07:10:32.000Z",
  });
  expect(accts[1].windows.map((w) => w.label)).toEqual(["7d"]);
});

it("returns nothing before the first reading", () => {
  expect(vendorAccounts(null)).toEqual([]);
});
