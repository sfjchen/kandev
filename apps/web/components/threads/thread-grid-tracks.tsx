"use client";

/**
 * Resizable Grid tracks for the Threads deck. Each column and row carries a
 * share of the board; drag handles between tiles move share between the 2
 * tracks they separate, arrow keys nudge them, and a double-click evens the
 * grid again. Shares persist per grid shape in local storage.
 */
import { useCallback, useState, type CSSProperties, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { getLocalStorage, setLocalStorage } from "@/lib/local-storage";
import { cn } from "@/lib/utils";
import {
  THREAD_PANE_GAP,
  THREAD_PANE_MIN_HEIGHT,
  THREAD_PANE_MIN_WIDTH,
  type ThreadLayoutResult,
} from "./thread-layout";

/** Board padding on each side at desktop widths (md:p-3). */
const BOARD_PADDING = 12;
/** Share moved by one arrow-key press on a focused handle. */
const KEY_STEP = 0.05;
const STORAGE_PREFIX = "kandev.threads.gridTracks.";

export type GridTracks = { columns: number[]; rows: number[] };
type Axis = "columns" | "rows";

/**
 * Returns `count` equal shares.
 */
function even(count: number): number[] {
  return Array.from({ length: count }, () => 1);
}

/**
 * Reads saved shares for a grid shape, or even shares when none fit it.
 */
function readTracks(columns: number, rows: number): GridTracks {
  const saved = getLocalStorage<GridTracks | null>(`${STORAGE_PREFIX}${columns}x${rows}`, null);
  const valid = (list: unknown, count: number) =>
    Array.isArray(list) && list.length === count && list.every((v) => Number.isFinite(v) && v > 0);
  if (saved && valid(saved.columns, columns) && valid(saved.rows, rows)) return saved;
  return { columns: even(columns), rows: even(rows) };
}

/**
 * Moves `delta` share from track `index + 1` to track `index`, keeping both at or above `minShare`.
 */
export function shiftShare(shares: number[], index: number, delta: number, minShare: number) {
  const pair = shares[index] + shares[index + 1];
  const lead = Math.min(Math.max(shares[index] + delta, minShare), pair - minShare);
  if (pair - minShare < minShare) return shares;
  const next = [...shares];
  next[index] = lead;
  next[index + 1] = pair - lead;
  return next;
}

/**
 * Evens saved shares that would squeeze a track below its floor on the current board.
 */
export function fitShares(shares: number[], length: number | undefined, min: number): number[] {
  if (!length) return shares;
  const available = length - (shares.length - 1) * THREAD_PANE_GAP;
  const total = shares.reduce((sum, share) => sum + share, 0);
  const tooSmall = shares.some((share) => (share / total) * available < min);
  return tooSmall && min * shares.length <= available ? even(shares.length) : shares;
}

/**
 * Holds track shares for the current grid shape, fitted to the board, and writes changes back to storage.
 */
export function useGridTracks(
  composition: ThreadLayoutResult,
  size: { width: number; height: number } | null,
) {
  const shape = `${composition.columns}x${composition.rows}`;
  const [state, setState] = useState(() => ({
    shape,
    tracks: readTracks(composition.columns, composition.rows),
  }));
  if (state.shape !== shape) {
    setState({ shape, tracks: readTracks(composition.columns, composition.rows) });
  }
  const saved =
    state.shape === shape ? state.tracks : readTracks(composition.columns, composition.rows);
  const tracks = {
    columns: fitShares(saved.columns, size?.width, THREAD_PANE_MIN_WIDTH),
    rows: fitShares(saved.rows, size?.height, THREAD_PANE_MIN_HEIGHT),
  };
  const update = useCallback(
    (next: GridTracks) => {
      setState({ shape, tracks: next });
      setLocalStorage(`${STORAGE_PREFIX}${shape}`, next);
    },
    [shape],
  );
  return { tracks, update };
}

/**
 * Builds the grid template for the current composition and shares.
 */
export function gridTemplateStyle(
  composition: ThreadLayoutResult,
  tracks: GridTracks,
): CSSProperties | undefined {
  if (composition.layout !== "grid") return undefined;
  const columns = composition.overflow
    ? `repeat(${composition.columns}, minmax(${THREAD_PANE_MIN_WIDTH}px, 1fr))`
    : tracks.columns.map((share) => `minmax(0, ${share}fr)`).join(" ");
  return {
    gridAutoFlow: composition.flow,
    gridTemplateRows: tracks.rows.map((share) => `minmax(0, ${share}fr)`).join(" "),
    gridTemplateColumns: columns,
  };
}

type SashProps = {
  axis: Axis;
  index: number;
  offset: number;
  /** Length in pixels when the handle must stop short, above a tile spanning its boundary. */
  length?: number;
  available: number;
  tracks: GridTracks;
  onChange: (next: GridTracks) => void;
};

/**
 * Renders 1 drag handle between 2 tracks, as a focusable separator.
 */
function GridSash({ axis, index, offset, length, available, tracks, onChange }: SashProps) {
  const { t } = useTranslation();
  const [dragging, setDragging] = useState(false);
  const shares = tracks[axis];
  const total = shares.reduce((sum, share) => sum + share, 0);
  const min = axis === "columns" ? THREAD_PANE_MIN_WIDTH : THREAD_PANE_MIN_HEIGHT;
  const minShare = (Math.min(min, available / shares.length) / available) * total;
  const apply = (delta: number) =>
    onChange({ ...tracks, [axis]: shiftShare(shares, index, delta, minShare) });
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const start = axis === "columns" ? event.clientX : event.clientY;
    const startShares = shares;
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    setDragging(true);
    const move = (moveEvent: globalThis.PointerEvent) => {
      const position = axis === "columns" ? moveEvent.clientX : moveEvent.clientY;
      const delta = ((position - start) / available) * total;
      onChange({ ...tracks, [axis]: shiftShare(startShares, index, delta, minShare) });
    };
    const end = () => {
      setDragging(false);
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", end);
      target.removeEventListener("pointercancel", end);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", end);
    target.addEventListener("pointercancel", end);
  };
  const vertical = axis === "columns";
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation={vertical ? "vertical" : "horizontal"}
      aria-label={t(vertical ? "threads:resizeColumns" : "threads:resizeRows")}
      title={t("threads:resizeHint")}
      data-testid={`thread-grid-sash-${axis}-${index}`}
      onPointerDown={onPointerDown}
      onDoubleClick={() => onChange({ ...tracks, [axis]: even(shares.length) })}
      onKeyDown={(event) => {
        const back = vertical ? "ArrowLeft" : "ArrowUp";
        const forward = vertical ? "ArrowRight" : "ArrowDown";
        if (event.key !== back && event.key !== forward) return;
        event.preventDefault();
        apply((event.key === forward ? KEY_STEP : -KEY_STEP) * total);
      }}
      style={vertical ? { left: offset, height: length } : { top: offset }}
      className={cn(
        "group absolute z-10 flex touch-none items-center justify-center outline-none",
        vertical
          ? "top-3 bottom-3 w-3 -translate-x-1/2 cursor-col-resize"
          : "left-3 right-3 h-3 -translate-y-1/2 cursor-row-resize",
      )}
    >
      <span
        className={cn(
          "rounded-full bg-primary/0 transition-colors group-hover:bg-primary/40 group-focus-visible:bg-primary",
          vertical ? "h-full w-0.5" : "h-0.5 w-full",
          dragging && "bg-primary",
        )}
      />
    </div>
  );
}

/**
 * Returns each inner boundary's offset from the board's border edge.
 */
function boundaries(shares: number[], size: number): number[] {
  const available = size - (shares.length - 1) * THREAD_PANE_GAP;
  const total = shares.reduce((sum, share) => sum + share, 0);
  let edge = BOARD_PADDING;
  return shares.slice(0, -1).map((share) => {
    edge += (share / total) * available;
    const center = edge + THREAD_PANE_GAP / 2;
    edge += THREAD_PANE_GAP;
    return center;
  });
}

/**
 * Overlays drag handles on a non-scrolling Grid, sized from the board's content box.
 */
export function GridSashes({
  composition,
  taskCount,
  size,
  tracks,
  onChange,
}: {
  composition: ThreadLayoutResult;
  taskCount: number;
  size: { width: number; height: number } | null;
  tracks: GridTracks;
  onChange: (next: GridTracks) => void;
}) {
  if (composition.layout !== "grid" || !size) return null;
  // A short final row's last tile spans the column boundaries from its start on, so those handles stop above it.
  const { rows, columns, flow } = composition;
  const lastRowTiles = taskCount - (rows - 1) * columns;
  const spans = flow === "row" && rows > 1 && lastRowTiles < columns;
  const lastRowTop = boundaries(tracks.rows, size.height).at(-1) ?? 0;
  const lengthFor = (axis: Axis, index: number) =>
    axis === "columns" && spans && index >= lastRowTiles - 1
      ? lastRowTop - BOARD_PADDING - THREAD_PANE_GAP / 2
      : undefined;
  const axes: { axis: Axis; length: number; show: boolean }[] = [
    { axis: "columns", length: size.width, show: !composition.overflow },
    { axis: "rows", length: size.height, show: true },
  ];
  return (
    <>
      {axes.map(({ axis, length, show }) =>
        show
          ? boundaries(tracks[axis], length).map((offset, index) => (
              <GridSash
                key={`${axis}-${index}`}
                axis={axis}
                index={index}
                offset={offset}
                length={lengthFor(axis, index)}
                available={length - (tracks[axis].length - 1) * THREAD_PANE_GAP}
                tracks={tracks}
                onChange={onChange}
              />
            ))
          : null,
      )}
    </>
  );
}
