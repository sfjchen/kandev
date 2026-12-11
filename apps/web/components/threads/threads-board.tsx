"use client";

import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
} from "react";
import { IconColumns } from "@tabler/icons-react";
import type { ActiveThread } from "@/lib/threads/active-threads";
import { useTranslation } from "react-i18next";
import { ThreadColumn } from "./thread-column";
import { useThreadColumnActivation } from "./use-thread-column-activation";
import { useThreadFocusRequest } from "./use-thread-focus-request";
import { useResponsiveBreakpoint } from "@/hooks/use-responsive-breakpoint";
import { MobileThreadPicker } from "./mobile-thread-picker";
import { ThreadTaskActionsProvider } from "./thread-task-actions";
import { useThreadSelectionRecovery } from "./use-thread-selection-recovery";
import { resolveThreadLayout, type ThreadLayoutResult } from "./thread-layout";
import { GridSashes, gridTemplateStyle, useGridTracks } from "./thread-grid-tracks";
import {
  SortablePanes,
  SortableThreadPane,
  usePaneZoom,
  useThreadPaneKeys,
  type ThreadPaneBindings,
} from "./thread-pane-controls";
import type { ThreadLayout } from "@/lib/state/slices/ui/thread-view-types";
import { cn } from "@/lib/utils";

type ThreadsBoardProps = {
  threads: ActiveThread[];
  isLoading?: boolean;
  layout?: ThreadLayout;
  autoHideComposer?: boolean;
  /** Column a deep link asked for; scrolled into view and ringed on arrival. */
  focusedTaskId?: string | null;
  /**
   * URL-driven callers must pass a stable request identity across target absence.
   * Omission keys dismissal to the resolved task ID for legacy callers, so a
   * temporary null target resets dismissal rather than retaining URL semantics.
   */
  focusRequestKey?: string | null;
  /** Session a task-detail link asked the target column to select. */
  focusedSessionId?: string | null;
  /** Removes a target session query after the target column proves it invalid. */
  onInvalidRequestedSession?: (taskId: string, sessionId: string) => void;
  onOpenTask: (taskId: string) => void;
  /** Persists a dragged pane order. */
  onReorder?: (orderedTaskIds: string[]) => void;
  /** Removes a pane's task from the view; omitted where the view is not hand-picked. */
  onRemove?: (taskId: string) => void;
  /** Composes the page header with the viewport's active phone thread. */
  renderHeader?: (activeMobileTaskId: string | null, gridHeightFallback: boolean) => ReactNode;
};

function ThreadsPlaceholder({ testId, children }: { testId: string; children: React.ReactNode }) {
  return (
    <div
      data-testid={testId}
      tabIndex={-1}
      className="flex h-full min-h-0 w-full flex-col items-center justify-center gap-2 px-6 text-center"
    >
      {children}
    </div>
  );
}

function ThreadsEmptyState() {
  const { t } = useTranslation();
  return (
    <ThreadsPlaceholder testId="threads-empty-state">
      <IconColumns aria-hidden="true" className="h-8 w-8 text-muted-foreground/50" />
      <p className="text-sm font-medium">{t("threads:emptyTitle")}</p>
      <p className="max-w-md text-sm text-muted-foreground">{t("threads:emptyBody")}</p>
    </ThreadsPlaceholder>
  );
}

function ThreadsLoadingState() {
  const { t } = useTranslation();
  return (
    <ThreadsPlaceholder testId="threads-loading-state">
      <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
        {t("threads:loading")}
      </p>
    </ThreadsPlaceholder>
  );
}

function focusThreadPicker(event: Event, column: Element | undefined) {
  const trigger = column?.querySelector<HTMLButtonElement>('[data-testid="thread-picker-trigger"]');
  if (!trigger) return;
  event.preventDefault();
  trigger.focus({ preventScroll: true });
}

type BoardSize = { height: number; width: number } | null;

function useBoardContentSize(
  boardRef: RefObject<HTMLDivElement | null>,
  isEmpty: boolean,
  setSize: Dispatch<SetStateAction<BoardSize>>,
) {
  useLayoutEffect(() => {
    const board = boardRef.current;
    if (!board) setSize(null);
    if (!board || typeof ResizeObserver === "undefined") return;
    let disposed = false;
    const observer = new ResizeObserver((entries) => {
      if (disposed) return;
      const entry = entries[0];
      if (entry) {
        const { height, width } = entry.contentRect;
        setSize((previous) =>
          previous?.height === height && previous.width === width ? previous : { height, width },
        );
      }
    });
    observer.observe(board);
    return () => {
      disposed = true;
      observer.disconnect();
    };
  }, [boardRef, isEmpty, setSize]);
}

function useThreadBoardLayout(
  orderedIds: readonly string[],
  layout: ThreadLayout,
  isMobile: boolean,
  focusedTaskId: string | null,
  zoomedId: string | null,
) {
  const [size, setSize] = useState<BoardSize>(null);
  const composition = resolveThreadLayout({
    layout,
    isMobile,
    taskCount: zoomedId ? 1 : orderedIds.length,
    contentHeight: size?.height ?? null,
    contentWidth: size?.width ?? null,
  });
  const layoutKey = [
    composition.layout,
    composition.rows,
    composition.columns,
    isMobile,
    size?.width,
    zoomedId,
  ].join(":");
  const activation = useThreadColumnActivation(orderedIds, focusedTaskId, layoutKey);
  useBoardContentSize(activation.boardRef, orderedIds.length === 0, setSize);
  const rememberThread = useThreadSelectionRecovery(
    orderedIds,
    activation.boardRef,
    isMobile,
    layoutKey,
  );
  return { ...activation, composition, layoutKey, rememberThread, size };
}

/**
 * Returns how many grid columns the last tile spans so a row-major grid leaves no empty cell.
 */
function lastTileSpan(composition: ThreadLayoutResult, count: number): number {
  if (composition.layout !== "grid" || composition.flow !== "row") return 1;
  return composition.rows * composition.columns - count + 1;
}

function useThreadPicker(
  boardRef: RefObject<HTMLDivElement | null>,
  isMobile: boolean,
  mobileTaskId: string | null,
  firstId: string | null,
) {
  const [open, setOpen] = useState(false);
  if (!isMobile && open) setOpen(false);
  const returnFocusTaskId = useRef<string | null>(null);
  const taskColumn = (taskId: string | null) =>
    Array.from(boardRef.current?.children ?? []).find(
      (element) => element.getAttribute("data-thread-column-id") === taskId,
    );
  function choose(taskId: string) {
    returnFocusTaskId.current = taskId;
    setOpen(true);
  }
  function select(taskId: string) {
    returnFocusTaskId.current = taskId;
    taskColumn(taskId)?.scrollIntoView({ inline: "start", block: "nearest", behavior: "instant" });
    setOpen(false);
  }
  function restoreFocus(event: Event) {
    focusThreadPicker(
      event,
      taskColumn(returnFocusTaskId.current) ?? taskColumn(mobileTaskId) ?? taskColumn(firstId),
    );
  }
  return { open, setOpen, choose, select, restoreFocus };
}

type ThreadPanesProps = {
  threads: ActiveThread[];
  isMobile: boolean;
  autoHideComposer: boolean;
  markedTaskId: string | null;
  focusedTaskId: string | null;
  focusedSessionId: string | null;
  layoutKey: string;
  activation: {
    preloadTaskIds: ReadonlySet<string>;
    detailTaskIds: ReadonlySet<string>;
    visibleTaskIds: ReadonlySet<string> | null;
    registerColumn: (taskId: string, element: HTMLElement | null) => void;
  };
  composition: ThreadLayoutResult;
  zoomedId: string | null;
  onToggleZoom: (taskId: string) => void;
  onChoose: (taskId: string) => void;
  onRemove?: (taskId: string) => void;
  onOpenTask: (taskId: string) => void;
  onInvalidRequestedSession?: (taskId: string, sessionId: string) => void;
};

/**
 * Renders the deck's chats: plain columns on phones, sortable panes with zoom
 * and remove controls on wider screens.
 */
function ThreadPanes(p: ThreadPanesProps) {
  const { activation } = p;
  return p.threads.map((thread, index) => {
    const column = (pane?: ThreadPaneBindings) => (
      <ThreadColumn
        key={thread.taskId}
        thread={thread}
        autoHideComposer={p.autoHideComposer}
        mobileNavigation={p.isMobile ? { onChoose: () => p.onChoose(thread.taskId) } : undefined}
        isFocused={thread.taskId === p.markedTaskId}
        layoutKey={p.layoutKey}
        requestedSessionId={thread.taskId === p.focusedTaskId ? p.focusedSessionId : null}
        isPreloaded={activation.preloadTaskIds.has(thread.taskId)}
        isDetailActive={activation.detailTaskIds.has(thread.taskId)}
        isMotionVisible={activation.visibleTaskIds?.has(thread.taskId) ?? true}
        onInvalidRequestedSession={p.onInvalidRequestedSession}
        onColumnRef={activation.registerColumn}
        onOpenTask={p.onOpenTask}
        pane={pane}
      />
    );
    if (p.isMobile) return column();
    const isLast = index === p.threads.length - 1;
    return (
      <SortableThreadPane
        key={thread.taskId}
        taskId={thread.taskId}
        index={index}
        hidden={p.zoomedId !== null && p.zoomedId !== thread.taskId}
        span={isLast && !p.zoomedId ? lastTileSpan(p.composition, p.threads.length) : 1}
        isZoomed={p.zoomedId === thread.taskId}
        canRemove={Boolean(p.onRemove)}
        onToggleZoom={p.onToggleZoom}
        onRemove={(taskId) => p.onRemove?.(taskId)}
        render={column}
      />
    );
  });
}

/**
 * Wires the deck's layout, zoom, resizable tracks, pane shortcuts and phone picker.
 */
function useBoardDeck(
  threads: ActiveThread[],
  layout: ThreadLayout,
  isMobile: boolean,
  activationTaskId: string | null,
) {
  const orderedIds = useMemo(() => threads.map((thread) => thread.taskId), [threads]);
  const zoom = usePaneZoom(orderedIds);
  const zoomedId = isMobile ? null : zoom.zoomedId;
  const board = useThreadBoardLayout(orderedIds, layout, isMobile, activationTaskId, zoomedId);
  const gridTracks = useGridTracks(board.composition, board.size);
  useThreadPaneKeys(board.boardRef, !isMobile && threads.length > 0, zoom.toggle);
  const picker = useThreadPicker(
    board.boardRef,
    isMobile,
    board.mobileTaskId,
    orderedIds[0] ?? null,
  );
  return { ...board, orderedIds, zoom, zoomedId, gridTracks, picker };
}

/**
 * Renders the non-empty deck: the scrolling board of panes plus the Grid's resize handles.
 */
function DeckBoard({
  deck,
  threads,
  isMobile,
  autoHideComposer,
  markedTaskId,
  focusedTaskId,
  focusedSessionId,
  onInteract,
  onReorder,
  onRemove,
  onOpenTask,
  onInvalidRequestedSession,
}: Pick<
  ThreadsBoardProps,
  "onReorder" | "onRemove" | "onOpenTask" | "onInvalidRequestedSession"
> & {
  deck: ReturnType<typeof useBoardDeck>;
  threads: ActiveThread[];
  isMobile: boolean;
  autoHideComposer: boolean;
  markedTaskId: string | null;
  focusedTaskId: string | null;
  focusedSessionId: string | null;
  onInteract: (event: SyntheticEvent) => void;
}) {
  return (
    <div className="relative flex min-h-0 min-w-0 flex-1">
      <div
        data-testid="threads-board"
        data-layout={deck.composition.layout}
        data-zoomed={deck.zoomedId ? "true" : undefined}
        ref={deck.boardRef}
        onWheelCapture={onInteract}
        // Capture phase: a column's own handlers must not be able to swallow the
        // interaction that retires the mark.
        onPointerDownCapture={onInteract}
        onFocusCapture={onInteract}
        className={cn(
          "min-h-0 min-w-0 w-full flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain md:gap-3 md:p-3 md:snap-none",
          deck.composition.layout === "grid" ? "grid" : "flex",
        )}
        style={gridTemplateStyle(deck.composition, deck.gridTracks.tracks)}
      >
        <SortablePanes ids={deck.orderedIds} onReorder={onReorder}>
          <ThreadPanes
            threads={threads}
            isMobile={isMobile}
            autoHideComposer={autoHideComposer}
            markedTaskId={markedTaskId}
            focusedTaskId={focusedTaskId}
            focusedSessionId={focusedSessionId}
            layoutKey={deck.layoutKey}
            activation={deck}
            composition={deck.composition}
            zoomedId={deck.zoomedId}
            onToggleZoom={deck.zoom.toggle}
            onChoose={deck.picker.choose}
            onRemove={onRemove}
            onOpenTask={onOpenTask}
            onInvalidRequestedSession={onInvalidRequestedSession}
          />
        </SortablePanes>
      </div>
      {!isMobile && (
        <GridSashes
          taskCount={deck.zoomedId ? 1 : threads.length}
          composition={deck.composition}
          size={deck.size}
          tracks={deck.gridTracks.tracks}
          onChange={deck.gridTracks.update}
        />
      )}
    </div>
  );
}

/**
 * The deck: every live agent conversation as its own column, scrolled
 * horizontally. Columns keep the order the selector gave them, so a thread the
 * reader is following does not jump while they read it.
 */
export function ThreadsBoard({
  threads,
  isLoading = false,
  layout = "columns",
  autoHideComposer = false,
  focusedTaskId = null,
  focusRequestKey = focusedTaskId,
  focusedSessionId = null,
  onInvalidRequestedSession,
  onOpenTask,
  onReorder,
  onRemove,
  renderHeader,
}: ThreadsBoardProps) {
  const { markedTaskId, activationTaskId, retire } = useThreadFocusRequest(
    focusedTaskId,
    focusRequestKey,
  );
  const { isMobile, isFinePointer } = useResponsiveBreakpoint();
  const deck = useBoardDeck(threads, layout, isMobile, activationTaskId);
  const { boardRef, mobileTaskId, composition, rememberThread, picker } = deck;
  const onInteract = (event: Parameters<typeof rememberThread>[0]) => {
    retire();
    rememberThread(event);
  };

  return (
    <ThreadTaskActionsProvider boardRef={boardRef}>
      <div className="flex h-full min-h-0 min-w-0 flex-col">
        {renderHeader?.(mobileTaskId, composition.heightFallback)}
        {threads.length === 0 ? (
          <div className="min-h-0 flex-1">
            {isLoading ? <ThreadsLoadingState /> : <ThreadsEmptyState />}
          </div>
        ) : (
          <DeckBoard
            deck={deck}
            threads={threads}
            isMobile={isMobile}
            autoHideComposer={autoHideComposer && !isMobile && isFinePointer}
            markedTaskId={markedTaskId}
            focusedTaskId={focusedTaskId}
            focusedSessionId={focusedSessionId}
            onInteract={onInteract}
            onReorder={onReorder}
            onRemove={onRemove}
            onOpenTask={onOpenTask}
            onInvalidRequestedSession={onInvalidRequestedSession}
          />
        )}
        {isMobile && threads.length > 0 && (
          <MobileThreadPicker
            threads={threads}
            selectedTaskId={mobileTaskId}
            open={picker.open}
            onOpenChange={picker.setOpen}
            onSelect={picker.select}
            onCloseAutoFocus={picker.restoreFocus}
          />
        )}
      </div>
    </ThreadTaskActionsProvider>
  );
}
