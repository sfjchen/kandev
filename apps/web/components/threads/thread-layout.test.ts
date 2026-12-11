import { describe, expect, it } from "vitest";
import { resolveThreadLayout } from "./thread-layout";

const grid = (taskCount: number, contentWidth: number | null, contentHeight: number | null) =>
  resolveThreadLayout({ layout: "grid", isMobile: false, taskCount, contentHeight, contentWidth });

describe("Threads layout composition", () => {
  it.each([
    [1, 1, 1],
    [2, 1, 2],
    [3, 2, 2],
    [4, 2, 2],
    [5, 2, 3],
    [6, 2, 3],
    [9, 3, 3],
  ])("auto-tiles %i chats into %ix%i on a large board", (taskCount, rows, columns) => {
    expect(grid(taskCount, 1872, 960)).toMatchObject({
      layout: "grid",
      rows,
      columns,
      flow: "row",
      overflow: false,
    });
  });

  it("caps rows by board height and scrolls sideways past the width floor", () => {
    expect(grid(9, 1232, 700)).toMatchObject({
      layout: "grid",
      rows: 2,
      columns: 5,
      flow: "column",
      overflow: true,
    });
  });

  it("trades columns for rows on a narrow, tall board", () => {
    expect(grid(6, 744, 1400)).toMatchObject({ rows: 3, columns: 2, overflow: false });
  });

  it("keeps 2 chats side by side on a short board", () => {
    expect(grid(2, 1232, 400)).toMatchObject({ layout: "grid", rows: 1, columns: 2 });
  });

  it.each([0, 400, 611.9])("falls back to Columns when 2 rows do not fit: %s", (height) => {
    expect(grid(5, 1232, height)).toEqual({
      layout: "columns",
      rows: 1,
      columns: 5,
      flow: "column",
      overflow: false,
      heightFallback: true,
    });
  });

  it("stays on Columns before measurement, on phones and for the Columns layout", () => {
    expect(grid(5, null, null)).toMatchObject({ layout: "columns", heightFallback: false });
    expect(
      resolveThreadLayout({ layout: "grid", isMobile: true, taskCount: 5, contentHeight: 900 }),
    ).toMatchObject({ layout: "columns", columns: 5, heightFallback: false });
    expect(
      resolveThreadLayout({
        layout: "columns",
        isMobile: false,
        taskCount: 0,
        contentHeight: null,
      }),
    ).toMatchObject({ layout: "columns", columns: 0 });
  });
});
