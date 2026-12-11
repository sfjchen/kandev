"use client";

/**
 * Pane controls for the desktop Threads deck: drag-to-reorder through
 * dnd-kit, zoom (one pane fills the board), remove from a picked view, and
 * keyboard moves between panes (Ctrl+Alt+Arrow, Ctrl+Alt+1-9, Ctrl+Alt+Enter).
 */
import { useEffect, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  IconWindowMaximize,
  IconWindowMinimize,
  IconGripVertical,
  IconX,
} from "@tabler/icons-react";
import { Button } from "@kandev/ui/button";
import { useTranslation } from "react-i18next";

const PANE_SELECTOR = "[data-thread-column-id]";
const ICON_BUTTON =
  "h-7 w-7 shrink-0 cursor-pointer [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11";

/** What a pane renders around its chat when the deck allows pane controls. */
export type ThreadPaneBindings = {
  setNodeRef: (element: HTMLElement | null) => void;
  style: CSSProperties;
  isDragging: boolean;
  handle: ReactNode;
  actions: ReactNode;
};

type PaneActionProps = {
  taskId: string;
  isZoomed: boolean;
  canRemove: boolean;
  onToggleZoom: (taskId: string) => void;
  onRemove: (taskId: string) => void;
};

/**
 * Renders the zoom toggle and, for picked views, the remove button.
 */
function PaneActions({ taskId, isZoomed, canRemove, onToggleZoom, onRemove }: PaneActionProps) {
  const { t } = useTranslation();
  const zoomLabel = t(isZoomed ? "threads:paneRestore" : "threads:paneZoom");
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className={ICON_BUTTON}
        aria-label={zoomLabel}
        aria-pressed={isZoomed}
        title={t(isZoomed ? "threads:paneRestoreHint" : "threads:paneZoomHint")}
        data-testid="thread-pane-zoom"
        onClick={() => onToggleZoom(taskId)}
      >
        {isZoomed ? (
          <IconWindowMinimize className="h-3.5 w-3.5" />
        ) : (
          <IconWindowMaximize className="h-3.5 w-3.5" />
        )}
      </Button>
      {canRemove && (
        <Button
          variant="ghost"
          size="icon"
          className={ICON_BUTTON}
          aria-label={t("threads:paneRemove")}
          title={t("threads:paneRemove")}
          data-testid="thread-pane-remove"
          onClick={() => onRemove(taskId)}
        >
          <IconX className="h-3.5 w-3.5" />
        </Button>
      )}
    </>
  );
}

/**
 * Wires 1 pane into the sortable deck and hands its bindings to the chat column.
 */
export function SortableThreadPane({
  taskId,
  index,
  hidden,
  span,
  render,
  ...actions
}: PaneActionProps & {
  index: number;
  hidden: boolean;
  span: number;
  render: (pane: ThreadPaneBindings) => ReactNode;
}) {
  const { t } = useTranslation();
  const sortable = useSortable({ id: taskId });
  const style: CSSProperties = {
    transform: CSS.Translate.toString(sortable.transform),
    transition: sortable.transition,
    zIndex: sortable.isDragging ? 20 : undefined,
    gridColumn: span > 1 ? `span ${span}` : undefined,
    display: hidden ? "none" : undefined,
  };
  const handle = (
    <button
      type="button"
      ref={sortable.setActivatorNodeRef}
      {...sortable.attributes}
      {...sortable.listeners}
      aria-label={t("threads:paneDrag", { index: index + 1 })}
      title={t("threads:paneDragHint", { index: index + 1 })}
      data-testid="thread-pane-drag"
      className="-ml-1.5 flex h-7 w-5 shrink-0 cursor-grab touch-none items-center justify-center rounded text-muted-foreground/60 hover:text-foreground active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-ring"
    >
      <IconGripVertical className="h-3.5 w-3.5" />
    </button>
  );
  return render({
    setNodeRef: sortable.setNodeRef,
    style,
    isDragging: sortable.isDragging,
    handle,
    actions: <PaneActions taskId={taskId} {...actions} />,
  });
}

/**
 * Provides drag-to-reorder for the deck's panes and reports the new order.
 */
export function SortablePanes({
  ids,
  onReorder,
  children,
}: {
  ids: string[];
  onReorder?: (ordered: string[]) => void;
  children: ReactNode;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    onReorder?.(arrayMove(ids, from, to));
  };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={ids} strategy={rectSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  );
}

/**
 * Returns the visible panes in DOM order.
 */
function visiblePanes(board: HTMLElement): HTMLElement[] {
  return Array.from(board.querySelectorAll<HTMLElement>(PANE_SELECTOR)).filter(
    (pane) => pane.getClientRects().length > 0,
  );
}

const DIRECTIONS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * Picks the pane nearest `from` in a direction, weighting off-axis distance double.
 */
export function nearestPane(
  from: DOMRect,
  candidates: { id: string; rect: DOMRect }[],
  [dx, dy]: [number, number],
): string | null {
  const cx = from.left + from.width / 2;
  const cy = from.top + from.height / 2;
  let best: { id: string; score: number } | null = null;
  for (const { id, rect } of candidates) {
    const ox = rect.left + rect.width / 2 - cx;
    const oy = rect.top + rect.height / 2 - cy;
    const along = ox * dx + oy * dy;
    if (along <= 1) continue;
    const score = along + 2 * Math.abs(dx ? oy : ox);
    if (!best || score < best.score) best = { id, score };
  }
  return best?.id ?? null;
}

/**
 * Scrolls a pane into view and moves focus into its composer, or onto the pane itself.
 */
export function focusPane(pane: HTMLElement) {
  pane.scrollIntoView({ block: "nearest", inline: "nearest" });
  pane.focus({ preventScroll: true });
  const editor = pane.querySelector<HTMLElement>('[contenteditable="true"], textarea');
  editor?.focus({ preventScroll: true });
}

/**
 * Resolves the pane a keyboard command acts on: the focused one, else the first visible.
 */
function currentPane(board: HTMLElement): HTMLElement | null {
  const active = document.activeElement?.closest<HTMLElement>(PANE_SELECTOR);
  if (active && board.contains(active)) return active;
  return visiblePanes(board)[0] ?? null;
}

/**
 * Handles 1 pane shortcut; returns whether it acted.
 */
function handlePaneKey(
  event: KeyboardEvent,
  board: HTMLElement,
  onToggleZoom: (taskId: string) => void,
): boolean {
  const panes = visiblePanes(board);
  const current = currentPane(board);
  if (event.key === "Enter") {
    const id = current?.getAttribute("data-thread-column-id");
    if (id) onToggleZoom(id);
    return Boolean(id);
  }
  const digit = /^Digit([1-9])$/.exec(event.code);
  if (digit) {
    const pane = panes[Number(digit[1]) - 1];
    if (pane) focusPane(pane);
    return Boolean(pane);
  }
  const direction = DIRECTIONS[event.key];
  if (!direction || !current) return false;
  const others = panes
    .filter((pane) => pane !== current)
    .map((pane) => ({
      id: pane.getAttribute("data-thread-column-id") ?? "",
      rect: pane.getBoundingClientRect(),
    }));
  const id = nearestPane(current.getBoundingClientRect(), others, direction);
  const target = panes.find((pane) => pane.getAttribute("data-thread-column-id") === id);
  if (target) focusPane(target);
  return Boolean(target);
}

/**
 * Binds Ctrl+Alt pane shortcuts while the deck is mounted.
 */
export function useThreadPaneKeys(
  boardRef: RefObject<HTMLDivElement | null>,
  enabled: boolean,
  onToggleZoom: (taskId: string) => void,
) {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey || !event.altKey || event.metaKey || event.shiftKey) return;
      if (event.defaultPrevented || event.isComposing) return;
      // AltGr reports as Ctrl+Alt on Windows layouts and types characters such as { and [.
      if (event.getModifierState("AltGraph")) return;
      const board = boardRef.current;
      if (!board || !handlePaneKey(event, board, onToggleZoom)) return;
      // Capture phase on window: the composer must not also treat Ctrl+Alt+Enter as send.
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [boardRef, enabled, onToggleZoom]);
}

/**
 * Holds the zoomed pane, dropping it when that task leaves the deck.
 */
export function usePaneZoom(orderedIds: readonly string[]) {
  const [zoomedId, setZoomedId] = useState<string | null>(null);
  const active = zoomedId && orderedIds.includes(zoomedId) ? zoomedId : null;
  if (zoomedId && !active) setZoomedId(null);
  const toggle = (taskId: string) => setZoomedId((current) => (current === taskId ? null : taskId));
  return { zoomedId: active, toggle };
}
