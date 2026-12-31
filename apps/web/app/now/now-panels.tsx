/**
 * The Now screen's decision dashboard parts: the stat tiles across the top, the Decide band of decision cards with
 * its "Accept all agent picks" button, the count of decisions made today, and the join of the cards with the task
 * feed.
 */
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  IconArchive,
  IconLayoutGridAdd,
  IconChecks,
  IconChevronDown,
  IconCircleCheck,
  IconPlayerPlay,
} from "@tabler/icons-react";
import TaskLink from "@/components/routing/task-link";
import { ProjectChip } from "./now-row";
import { Button } from "@kandev/ui/button";
import { Skeleton } from "@kandev/ui/skeleton";
import type { StuckJob } from "@/lib/now/pending";
import { getLocalStorage, setLocalStorage } from "@/lib/local-storage";
import { decisionNavId, fullyRecommended, type Decision } from "@/lib/now/decide";
import type { ClarificationAnswer } from "@/lib/types/http";
import { cn } from "@/lib/utils";
import { shortAge, type buildNowFeed, type NowItem, type NowTask } from "@/lib/now/now-feed";
import { DecisionCard } from "./decision-card";

/**
 * Returns today's local date as YYYY-MM-DD, the key of the decided-today counter.
 */
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Counts the decisions sent from Now today, kept per day in localStorage, and returns the count with an increment.
 */
export function useDecidedToday(): [number, () => void] {
  const key = `kandev.now.decided.${today()}`;
  const [n, setN] = useState(() => getLocalStorage<number>(key, 0));
  const bump = useCallback(() => {
    const next = getLocalStorage<number>(key, 0) + 1;
    setLocalStorage(key, next);
    setN(next);
  }, [key]);
  return [n, bump];
}

export type Tile = { id: string; label: string; value: string; hint?: string; tone?: string };

/**
 * Renders the stat tiles; each scrolls to its band when it has one.
 */
export function StatTiles({ tiles }: { tiles: Tile[] }) {
  const go = (id: string) =>
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <div className="grid grid-cols-5 gap-1 sm:gap-2">
      {tiles.map((t) => (
        <button
          key={t.label}
          type="button"
          onClick={() => go(t.id)}
          className="flex min-h-12 min-w-0 flex-col items-start justify-between rounded-xl border bg-card px-1.5 py-1 text-left transition-colors duration-150 hover:bg-muted/40 sm:min-h-16 sm:px-3 sm:py-2"
        >
          <span className="max-w-full truncate text-[10px] font-semibold text-muted-foreground sm:text-[11px] sm:tracking-wide sm:uppercase">
            {t.label}
          </span>
          <span
            className={cn("text-lg font-semibold tabular-nums leading-tight sm:text-2xl", t.tone)}
          >
            {t.value}
          </span>
          {t.hint && (
            <span className="hidden max-w-full truncate text-[11px] text-muted-foreground sm:block">
              {t.hint}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

type BandProps = {
  /** Every pending decision; cards outside the project filter stay mounted but hidden, so an Undo countdown keeps
   * running when the filter changes. */
  decisions: Decision[];
  shown: Set<string>;
  repoOf: (taskId: string) => string | null;
  focusId: string | null;
  /** The card that shows every option: the one the user expanded or reached with j/k, else the oldest. */
  expandedId: string | null;
  now: number;
  onSend: (
    d: Decision,
    answers: ClarificationAnswer[],
    late: (a: ClarificationAnswer[]) => Promise<unknown>,
  ) => Promise<void>;
  onSkip: (d: Decision) => Promise<void>;
  onSent: (d: Decision) => void;
  onFocus: (id: string) => void;
  onOpen: (d: Decision) => void;
  onPeek: (d: Decision) => void;
  onExpand: (id: string) => void;
};

/**
 * Renders a bulk button that asks once, inline, before it acts on every row it counts. Hidden below 2 rows, where
 * the row's own button is as fast.
 */
export function ConfirmAll({
  count,
  label,
  ask,
  confirm,
  onConfirm,
}: {
  count: number;
  label: string;
  ask: string;
  confirm: string;
  onConfirm: () => void;
}) {
  const { t } = useTranslation("now");
  const [asking, setAsking] = useState(false);
  if (count < 2) return null;
  if (!asking)
    return (
      <Button
        size="sm"
        variant="outline"
        className="ml-auto normal-case tracking-normal"
        onClick={() => setAsking(true)}
      >
        <IconChecks /> {label}
      </Button>
    );
  return (
    <span className="ml-auto flex items-center gap-1 normal-case tracking-normal">
      <span className="text-xs font-normal text-muted-foreground">{ask}</span>
      <Button
        size="sm"
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {confirm}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>
        {t("cancel")}
      </Button>
    </span>
  );
}

/**
 * Opens every row of a band side by side in the Threads grid, replacing the grid's earlier picks.
 */
export function GridAll({
  items,
  onOpen,
}: {
  items: NowItem[];
  onOpen: (taskIds: string[], options: { replace: boolean }) => void;
}) {
  const { t } = useTranslation("now");
  if (items.length < 2) return null;
  return (
    <Button
      size="sm"
      variant="outline"
      className="ml-auto normal-case tracking-normal"
      title={t("gridAllHint")}
      onClick={() =>
        onOpen(
          items.map((i) => i.task.id),
          { replace: true },
        )
      }
    >
      <IconLayoutGridAdd /> {t("gridAll", { count: items.length })}
    </Button>
  );
}

/**
 * Offers to move every finished task the user has already read to Done, the usual end of a review.
 */
export function ReadDoneAll({
  items,
  onDone,
}: {
  items: NowItem[];
  onDone: (items: NowItem[]) => void;
}) {
  const { t } = useTranslation("now");
  // Read means the task sits in Review with a summary that lists no unread session.
  const read = items.filter((i) => i.task.state === "REVIEW" && i.task.status_summary && !i.unread);
  return (
    <ConfirmAll
      count={read.length}
      label={t("doneRead", { count: read.length })}
      ask={t("doneReadAsk", { count: read.length })}
      confirm={t("doneConfirm")}
      onConfirm={() => onDone(read)}
    />
  );
}

/**
 * Shows the calm empty state that replaces the needs-you band when nothing waits on the user.
 */
export function AllClear({ running }: { running: number }) {
  const { t } = useTranslation("now");
  return (
    <div className="flex items-center gap-2 rounded-md px-3 py-3 text-sm text-muted-foreground">
      <IconCircleCheck className="size-4 text-success" aria-hidden />
      <span>
        {running > 0 ? t("nothingNeedsYouRunning", { count: running }) : t("nothingNeedsYou")}
      </span>
    </div>
  );
}

/**
 * Renders the Decide band: 1 card per pending question bundle, oldest first, under a header with the count and the
 * bulk accept, which reaches only the cards the filter shows.
 */
export function DecisionsBand(p: BandProps) {
  const { t } = useTranslation("now");
  const [acceptAll, setAcceptAll] = useState(0);
  const shown = p.decisions.filter((d) => p.shown.has(d.pendingId));
  const withPicks = shown.filter(fullyRecommended).length;
  return (
    <section id="now-decide" hidden={shown.length === 0} className="scroll-mt-4 space-y-2">
      <h2 className="flex items-center gap-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        <span className="text-warning">{t("bandDecide")}</span>
        <span className="tabular-nums">{shown.length}</span>
        <ConfirmAll
          count={withPicks}
          label={t("acceptAll", { count: withPicks })}
          ask={t("acceptAllAsk", { count: withPicks })}
          confirm={t("send")}
          onConfirm={() => setAcceptAll((n) => n + 1)}
        />
      </h2>
      <ul className="space-y-3">
        {p.decisions.map((d) => (
          <DecisionCard
            key={d.pendingId}
            decision={d}
            hidden={!p.shown.has(d.pendingId)}
            repoName={p.repoOf(d.taskId)}
            focused={p.focusId === decisionNavId(d.pendingId)}
            now={p.now}
            acceptAll={acceptAll}
            onSend={(answers, late) => p.onSend(d, answers, late)}
            onSkip={() => p.onSkip(d)}
            onSent={() => p.onSent(d)}
            onFocus={() => p.onFocus(decisionNavId(d.pendingId))}
            onOpen={() => p.onOpen(d)}
            onPeek={() => p.onPeek(d)}
            onExpand={() => p.onExpand(decisionNavId(d.pendingId))}
            expanded={p.expandedId === decisionNavId(d.pendingId)}
          />
        ))}
      </ul>
    </section>
  );
}

/** 1 focusable entry: a decision card ("d:" + pending id, item null) or a task row. */
export type NavEntry = { id: string; item: NowItem | null };

/**
 * Drops needs-you rows whose question already has a decision card.
 */
export function uncovered(needs: NowItem[], decisions: Decision[]): NowItem[] {
  const asked = new Set(decisions.map((d) => d.taskId));
  return needs.filter((i) => !(i.reason === "question" && asked.has(i.task.id)));
}

/**
 * Joins the decision cards with the task feed: filters cards by project, drops needs-you rows a card already covers,
 * and lists every focusable entry in screen order.
 */
export function useDecideView(
  decisions: Decision[],
  view: ReturnType<typeof buildNowFeed>,
  review: NowItem[],
  tasks: NowTask[],
  repoFilter: string | null,
) {
  const repoOfTask = useMemo(
    () => new Map(tasks.map((t) => [t.id, t.repositories?.[0]?.repository_id ?? null])),
    [tasks],
  );
  const cards = useMemo(
    () =>
      repoFilter ? decisions.filter((d) => repoOfTask.get(d.taskId) === repoFilter) : decisions,
    [decisions, repoFilter, repoOfTask],
  );
  const needs = useMemo(() => uncovered(view.needs, decisions), [decisions, view.needs]);
  const flat = useMemo(() => [...needs, ...review, ...view.running], [needs, review, view.running]);
  const nav = useMemo<NavEntry[]>(
    () => [
      ...cards.map((d) => ({ id: decisionNavId(d.pendingId), item: null })),
      ...flat.map((i) => ({ id: i.task.id, item: i })),
    ],
    [cards, flat],
  );
  const shown = useMemo(() => new Set(cards.map((d) => d.pendingId)), [cards]);
  return { cards, shown, needs, flat, nav, repoOfTask };
}

/**
 * Builds the stat tiles: what to decide, what to review, what runs, and how many decisions went out today.
 */
export function useTiles(
  cards: Decision[],
  needs: NowItem[],
  view: ReturnType<typeof buildNowFeed>,
  { decided, now, review }: { decided: number; now: number; review: number },
): Tile[] {
  const { t } = useTranslation("now");
  const waits = [...cards.map((d) => d.createdAt), ...needs.map((i) => i.since)].sort();
  const unread = view.review.filter((i) => i.unread).length;
  return [
    {
      id: "now-decide",
      label: t("tileDecide"),
      value: String(cards.length + needs.length),
      hint: waits[0] ? t("tileOldest", { age: shortAge(waits[0], now) }) : t("tileNone"),
      tone: cards.length + needs.length > 0 ? "text-warning" : "text-success",
    },
    {
      id: "now-review",
      label: t("tileReview"),
      value: String(review),
      hint: t("tileReviewHint", { total: view.review.length, unread }),
      tone: "text-info",
    },
    { id: "now-running", label: t("tileRunning"), value: String(view.running.length) },
    {
      id: "now-backlog",
      label: t("tileBacklog"),
      value: String(view.backlog.length),
      hint: t("tileBacklogHint"),
    },
    { id: "now-decide", label: t("tileDecided"), value: String(decided), hint: t("tileToday") },
  ];
}

/** How many backlog tasks show before the rest fold behind 1 button. */
const BACKLOG_FOLD = 6;

type BacklogProps = {
  items: NowItem[];
  repoName: (repoId: string | null) => string | null;
  now: number;
  onStart: (item: NowItem) => void;
  onArchive: (item: NowItem) => void;
  onPeek: (item: NowItem) => void;
};

/**
 * Renders 1 backlog row: title, project and age, with Start (moves it into the workflow's start step, which starts
 * the agent) and Archive.
 */
function BacklogRow({
  item,
  repo,
  now,
  onStart,
  onArchive,
  onPeek,
}: {
  item: NowItem;
  repo: string | null;
  now: number;
  onStart: () => void;
  onArchive: () => void;
  onPeek: () => void;
}) {
  const { t } = useTranslation("now");
  return (
    <li className="group flex items-center gap-2 rounded-md px-3 py-1.5 hover:bg-muted/40">
      <TaskLink
        taskId={item.task.id}
        className="min-w-0 flex-1 truncate text-sm hover:underline"
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          onPeek();
        }}
      >
        {item.task.title}
      </TaskLink>
      {repo && <ProjectChip name={repo} />}
      <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
        {shortAge(item.task.created_at ?? item.since, now)}
      </span>
      <Button size="sm" variant="ghost" onClick={onStart} title={t("startHint")}>
        <IconPlayerPlay /> <span className="hidden sm:inline">{t("start")}</span>
      </Button>
      <Button
        size="icon-lg"
        variant="ghost"
        onClick={onArchive}
        aria-label={t("archive")}
        title={t("archive")}
      >
        <IconArchive />
      </Button>
    </li>
  );
}

/**
 * Renders the Backlog band: tasks never started, newest first, folded to the first 6, each 1 click from starting or
 * archiving.
 */
export function BacklogBand(p: BacklogProps) {
  const { t } = useTranslation("now");
  const [open, setOpen] = useState(false);
  if (p.items.length === 0) return null;
  const shown = open ? p.items : p.items.slice(0, BACKLOG_FOLD);
  return (
    <section id="now-backlog" className="scroll-mt-4 space-y-0.5">
      <h2 className="flex items-center gap-2 px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        <span>{t("bandBacklog")}</span>
        <span className="tabular-nums">{p.items.length}</span>
      </h2>
      <ul className="space-y-0.5">
        {shown.map((i) => (
          <BacklogRow
            key={i.task.id}
            item={i}
            repo={p.repoName(i.repoId)}
            now={p.now}
            onStart={() => p.onStart(i)}
            onArchive={() => p.onArchive(i)}
            onPeek={() => p.onPeek(i)}
          />
        ))}
      </ul>
      {shown.length < p.items.length && (
        <Button
          variant="ghost"
          className="w-full justify-start gap-3 px-3 text-muted-foreground"
          onClick={() => setOpen(true)}
        >
          <IconChevronDown /> {t("showMoreReview", { count: p.items.length - shown.length })}
        </Button>
      )}
    </section>
  );
}

/**
 * Renders a titled band of rows, or nothing when it is empty.
 */
export function Band({
  id,
  title,
  count,
  tone,
  action,
  children,
}: {
  id?: string;
  title: string;
  count: number;
  tone?: string;
  /** A bulk button at the header's right end. */
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  if (count === 0) return null;
  return (
    <section id={id} className="scroll-mt-4 space-y-0.5">
      <h2 className="flex items-center gap-2 px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        <span className={tone}>{title}</span>
        <span className="tabular-nums">{count}</span>
        {action}
      </h2>
      <ul className="space-y-0.5">{children}</ul>
    </section>
  );
}

/**
 * Holds the list's place while the first load runs, so rows land where the eye already is.
 */
export function LoadingRows() {
  const { t } = useTranslation("now");
  return (
    <div role="status" aria-label={t("loading")} className="space-y-0.5">
      {["w-2/5", "w-3/5", "w-1/2", "w-2/3", "w-2/5"].map((w, i) => (
        <div key={i} className="space-y-2 px-3 py-3">
          <Skeleton className={cn("h-4 motion-reduce:animate-none", w)} />
          <Skeleton className="h-3 w-4/5 motion-reduce:animate-none" />
        </div>
      ))}
    </div>
  );
}

/**
 * Lists the stuck detached jobs (ljob, heavy queue) with why each is stuck.
 */
export function JobsBand({ jobs }: { jobs: StuckJob[] }) {
  const { t } = useTranslation("now");
  return (
    <Band title={t("bandJobs")} count={jobs.length} tone="text-warning">
      {jobs.map((j, i) => (
        <li
          key={`${i}:${j.what}`}
          className="flex flex-wrap items-baseline gap-x-2 rounded-md px-3 py-1.5 text-sm"
        >
          <span className="font-medium">{j.what}</span>
          <span className="text-xs text-muted-foreground">{j.why}</span>
        </li>
      ))}
    </Band>
  );
}

/**
 * Shows the backlog count with the board link, the restore link for dismissed rows, and the keyboard hints.
 */
export function Footer({
  rest,
  dismissed,
  onBoard,
  onRestore,
}: {
  rest: number;
  dismissed: number;
  onBoard: () => void;
  onRestore: () => void;
}) {
  const { t } = useTranslation("now");
  return (
    <footer className="flex flex-wrap items-center justify-between gap-2 border-t px-3 pt-3 text-xs text-muted-foreground">
      <span className="flex gap-4">
        <button
          type="button"
          onClick={onBoard}
          className="hover:text-foreground [@media(pointer:coarse)]:min-h-11"
        >
          {t("restLink", { count: rest })}
        </button>
        {dismissed > 0 && (
          <button
            type="button"
            onClick={onRestore}
            className="hover:text-foreground [@media(pointer:coarse)]:min-h-11"
          >
            {t("showDismissed", { count: dismissed })}
          </button>
        )}
      </span>
      <span className="hidden font-mono text-[11px] sm:inline">{t("keysHint")}</span>
    </footer>
  );
}

/**
 * Renders the button that shows a band's folded rows.
 */
export function UnfoldRow({ count, onClick }: { count: number; onClick: () => void }) {
  const { t } = useTranslation("now");
  return (
    <li>
      <Button
        variant="ghost"
        className="w-full justify-start gap-3 px-3 text-muted-foreground"
        onClick={onClick}
      >
        <IconChevronDown /> {t("showMoreReview", { count })}
      </Button>
    </li>
  );
}
