/**
 * Resolves how the Threads deck tiles its chats. Grid auto-tiles by count and
 * board size (1 full, 2 side by side, 3-4 as 2x2, more as near-square tiles),
 * and scrolls sideways only when the tiles would fall below their size floor.
 */
import type { ThreadLayout } from "@/lib/state/slices/ui/thread-view-types";

/** Narrowest pane that keeps a chat readable. */
export const THREAD_PANE_MIN_WIDTH = 360;
/** Shortest pane that keeps a transcript and composer usable. */
export const THREAD_PANE_MIN_HEIGHT = 300;
/** Board gap between panes (md:gap-3). */
export const THREAD_PANE_GAP = 12;

export type ThreadLayoutResult = {
  layout: ThreadLayout;
  rows: number;
  columns: number;
  /** Row-major when every tile fits, column-major when the grid scrolls sideways. */
  flow: "row" | "column";
  /** Tiles exceed the board width, so the board scrolls and tracks stay at their floor. */
  overflow: boolean;
  heightFallback: boolean;
};

/**
 * Counts how many tracks of `min` fit in `size` with the board gap between them.
 */
function fit(size: number, min: number): number {
  return Math.max(1, Math.floor((size + THREAD_PANE_GAP) / (min + THREAD_PANE_GAP)));
}

/**
 * Picks rows and columns near a square, capped by what the board can fit, and
 * trades a capped dimension for the other before it scrolls.
 */
export function tileGrid(taskCount: number, maxColumns: number, maxRows: number) {
  const ideal = Math.ceil(Math.sqrt(taskCount));
  let columns = Math.min(ideal, maxColumns);
  let rows = Math.ceil(taskCount / columns);
  if (rows > maxRows) {
    rows = maxRows;
    columns = Math.ceil(taskCount / rows);
  }
  return { rows, columns, idealRows: Math.ceil(taskCount / ideal) };
}

/**
 * Resolves the deck composition for the saved layout, device class and measured board.
 */
export function resolveThreadLayout({
  layout,
  isMobile,
  taskCount,
  contentHeight,
  contentWidth = null,
}: {
  layout: ThreadLayout;
  isMobile: boolean;
  taskCount: number;
  contentHeight: number | null;
  contentWidth?: number | null;
}): ThreadLayoutResult {
  const columns: ThreadLayoutResult = {
    layout: "columns",
    rows: 1,
    columns: taskCount,
    flow: "column",
    overflow: false,
    heightFallback: false,
  };
  if (layout !== "grid" || isMobile || taskCount === 0) return columns;
  if (contentHeight === null) return columns;
  const maxColumns = contentWidth === null ? taskCount : fit(contentWidth, THREAD_PANE_MIN_WIDTH);
  const maxRows = fit(contentHeight, THREAD_PANE_MIN_HEIGHT);
  const tiles = tileGrid(taskCount, maxColumns, maxRows);
  if (tiles.rows === 1 && tiles.idealRows > 1) return { ...columns, heightFallback: true };
  const overflow = tiles.columns > maxColumns;
  return {
    layout: "grid",
    rows: tiles.rows,
    columns: tiles.columns,
    flow: overflow ? "column" : "row",
    overflow,
    heightFallback: false,
  };
}
