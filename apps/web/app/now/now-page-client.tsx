/**
 * The Now screen, laid out as a decision dashboard: stat tiles, then decision cards for every pending agent
 * question (with the agent's pick pre-selected, pros and cons, and 1-key sending), then the other tasks that need
 * the user, finished work to review with each agent's report gist, and a side column with quota, running agents and
 * stuck jobs. Everything else stays behind the Board link.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { IconChevronDown, IconCircleCheck, IconLayoutKanban } from "@tabler/icons-react";
import { Button } from "@kandev/ui/button";
import { Skeleton } from "@kandev/ui/skeleton";
import { PageShell } from "@/components/page-shell";
import { useToast } from "@/components/toast-provider";
import { useNowFeed } from "@/hooks/domains/now/use-now-feed";
import { useDismissed } from "@/hooks/domains/now/use-dismissed";
import { useJobs, useQuota } from "@/hooks/domains/now/use-meters";
import { useDecisions } from "@/hooks/domains/now/use-decisions";
import { useReportGists } from "@/hooks/domains/now/use-report-gists";
import { useRouter } from "@/lib/routing/client-router";
import { linkToTask, linkToTaskOverview } from "@/lib/links";
import { getLocalStorage, setLocalStorage } from "@/lib/local-storage";
import {
  buildNowFeed,
  countByRepo,
  nextNeeds,
  type Dismissed,
  type NowItem,
} from "@/lib/now/now-feed";
import { pendingCounts, pendingLine, type StuckJob } from "@/lib/now/pending";
import { cn } from "@/lib/utils";
import { NowRow, projectHue } from "./now-row";
import {
  DecisionsBand,
  ReadDoneAll,
  StatTiles,
  uncovered,
  useDecidedToday,
  useDecideView,
  useTiles,
  type NavEntry,
  type Tile,
} from "./now-panels";
import { QuotaStrip } from "./quota-strip";

const FILTER_KEY = "kandev.now.repoFilter";
/** How many finished tasks show before the rest fold behind 1 button. */
const REVIEW_FOLD = 12;

/**
 * Returns the current time, refreshed every 30 s so relative ages stay current.
 */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/**
 * Mirrors the needs-you count into the tab title and the home-screen app badge, and restores the
 * previous title on leaving the page.
 */
function useAttentionBadge(count: number) {
  useEffect(() => {
    const before = document.title;
    return () => {
      document.title = before;
    };
  }, []);
  useEffect(() => {
    document.title = count > 0 ? `(${count}) Now · Kandev` : "Now · Kandev";
    const nav = navigator as Navigator & {
      setAppBadge?: (n: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    if (count > 0) void nav.setAppBadge?.(count).catch(() => {});
    else void nav.clearAppBadge?.().catch(() => {});
  }, [count]);
}

const MOVE_KEYS: ReadonlySet<string> = new Set(["j", "k", "ArrowDown", "ArrowUp", "b"]);

type KeyActions = {
  items: NavEntry[];
  focus: number;
  setFocus: (i: number) => void;
  open: (item: NowItem) => void;
  done: (item: NowItem) => void;
  dismiss: (item: NowItem) => void;
  toggleReply: (item: NowItem) => void;
  board: () => void;
};

/**
 * Binds j/k (or arrows) to move, Enter to open, r to reply, e to mark done, x to dismiss and b for the board.
 * Skips typing targets, dialogs, held keys and Enter on links or buttons, which act on their own. A focused decision
 * card binds its own keys, so the row keys skip it.
 */
function useNowKeys({
  items,
  focus,
  setFocus,
  open,
  done,
  dismiss,
  toggleReply,
  board,
}: KeyActions) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (
        el?.closest("input, textarea, select, [contenteditable=true], [role=dialog], [role=menu]")
      )
        return;
      if (e.key === "Enter" && el?.closest("button, a")) return;
      const cur = items[focus]?.item;
      // A focused decision card owns every key but moving and the board.
      if (!cur && !MOVE_KEYS.has(e.key)) return;
      const acts: Record<string, () => void> = {
        j: () => setFocus(Math.min(items.length - 1, focus + 1)),
        ArrowDown: () => setFocus(Math.min(items.length - 1, focus + 1)),
        k: () => setFocus(Math.max(0, focus - 1)),
        ArrowUp: () => setFocus(Math.max(0, focus - 1)),
        Enter: () => cur && open(cur),
        o: () => cur && open(cur),
        r: () => cur && toggleReply(cur),
        e: () => cur?.bucket === "review" && done(cur),
        x: () => cur && dismiss(cur),
        b: board,
      };
      const act = acts[e.key];
      if (!act) return;
      e.preventDefault();
      act();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [items, focus, setFocus, open, done, dismiss, toggleReply, board]);
}

type Chip = { id: string | null; name: string; active: number; needs: number };

/**
 * Renders the project filter strip; a project's needs-you count shows in amber.
 */
function FilterChips({
  chips,
  value,
  onChange,
}: {
  chips: Chip[];
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const { t } = useTranslation("now");
  if (chips.length <= 2) return null;
  return (
    <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
      {chips.map((c) => (
        <button
          key={c.id ?? "all"}
          type="button"
          onClick={() => onChange(c.id)}
          aria-pressed={value === c.id}
          className={cn(
            "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors duration-150 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:px-3.5",
            value === c.id
              ? "border-foreground/20 bg-foreground/5 text-foreground"
              : "border-transparent text-muted-foreground hover:bg-muted/60",
          )}
        >
          {c.id && (
            <span
              aria-hidden
              className="size-1.5 rounded-full"
              style={{ background: `oklch(0.68 0.13 ${projectHue(c.name)})` }}
            />
          )}
          {c.id ? c.name : t("all")}
          <span className="tabular-nums opacity-70">{c.active}</span>
          {c.needs > 0 && (
            <span className="tabular-nums font-semibold text-warning">{c.needs}!</span>
          )}
        </button>
      ))}
    </div>
  );
}

/**
 * Renders a titled band of rows, or nothing when it is empty.
 */
function Band({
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
 * Shows the calm empty state that replaces the needs-you band when nothing waits on the user.
 */
function AllClear({ running }: { running: number }) {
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
 * Holds the list's place while the first load runs, so rows land where the eye already is.
 */
function LoadingRows() {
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
 * Builds the project chips: "All" first, then projects with active work, busiest first.
 */
function useChips(
  tasks: Parameters<typeof countByRepo>[0],
  repos: Map<string, string>,
  dismissed: Dismissed,
): Chip[] {
  return useMemo(() => {
    const counts = countByRepo(tasks, dismissed);
    const total = [...counts.values()].reduce((n, c) => n + c.active, 0);
    const list: Chip[] = [...counts.entries()]
      .map(([id, c]) => ({ id, name: repos.get(id) ?? "repo", ...c }))
      .sort((a, b) => b.needs - a.needs || b.active - a.active);
    return [
      { id: null, name: "All", active: total, needs: list.reduce((n, c) => n + c.needs, 0) },
      ...list,
    ];
  }, [tasks, repos]);
}

/**
 * Wraps the feed's actions with toasts and navigation for the page.
 */
function useRowActions(feed: ReturnType<typeof useNowFeed>) {
  const { t } = useTranslation("now");
  const router = useRouter();
  const { toast } = useToast();
  const [replyFor, setReplyFor] = useState<string | null>(null);
  const openTask = useCallback((id: string) => router.push(linkToTask(id)), [router]);
  const open = useCallback((item: NowItem) => openTask(item.task.id), [openTask]);
  const board = useCallback(() => router.push(linkToTaskOverview({ board: true })), [router]);
  const done = useCallback(
    (item: NowItem) => {
      feed.done(item.task).then(
        () => toast({ title: `Done: ${item.task.title}`, variant: "success" }),
        (err: unknown) =>
          toast({ title: "Could not mark done", description: String(err), variant: "error" }),
      );
    },
    [feed, toast],
  );
  const reply = useCallback(
    async (item: NowItem, text: string) => {
      try {
        await feed.reply(item.task, text);
        toast({ title: "Reply sent", variant: "success" });
      } catch (err) {
        toast({ title: "Could not send reply", description: String(err), variant: "error" });
        throw err;
      }
    },
    [feed, toast],
  );
  const toggleReply = useCallback(
    (item: NowItem) => setReplyFor((cur) => (cur === item.task.id ? null : item.task.id)),
    [],
  );
  const doneMany = useCallback(
    (items: NowItem[]) => {
      void Promise.allSettled(items.map((i) => feed.done(i.task))).then((rs) => {
        const failed = rs.filter((r) => r.status === "rejected").length;
        if (failed) toast({ title: t("doneManyFailed", { count: failed }), variant: "error" });
        else toast({ title: t("doneMany", { count: items.length }), variant: "success" });
      });
    },
    [feed, toast, t],
  );
  return { open, openTask, board, done, doneMany, reply, replyFor, setReplyFor, toggleReply };
}

/**
 * Lists the stuck detached jobs (ljob, heavy queue) with why each is stuck.
 */
function JobsBand({ jobs }: { jobs: StuckJob[] }) {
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
function Footer({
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
 * Limits the review band to its newest rows until the user unfolds it. Returns the rows to show and how many are folded.
 */
function useReviewFold(all: NowItem[]) {
  const [open, setOpen] = useState(false);
  // A fold that would hide a single row costs as much space as the row.
  const folds = !open && all.length > REVIEW_FOLD + 1;
  const review = useMemo(() => (folds ? all.slice(0, REVIEW_FOLD) : all), [folds, all]);
  // The button goes away with the fold, so focus moves to the first row it uncovers.
  const unfold = () => {
    const first = all[review.length];
    setOpen(true);
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(`li[data-task-id="${CSS.escape(first.task.id)}"] a`)
        ?.focus(),
    );
  };
  return { review, folded: all.length - review.length, unfold };
}

/**
 * Renders the button that shows a band's folded rows.
 */
function UnfoldRow({ count, onClick }: { count: number; onClick: () => void }) {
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

/**
 * Tracks the focused row by task id, so polls that reorder rows keep focus on the same task. When that task leaves
 * the list, focus stays at its last position. Returns the index, an index setter for j/k and an id setter.
 */
function useRowFocus(items: NavEntry[]) {
  const [focusId, setFocusId] = useState<string | null>(null);
  const last = useRef(0);
  const found = items.findIndex((i) => i.id === focusId);
  const focus = found >= 0 ? found : Math.min(last.current, Math.max(0, items.length - 1));
  last.current = focus;
  const setFocus = useCallback((i: number) => setFocusId(items[i]?.id ?? null), [items]);
  return { focus, focusedId: items[focus]?.id ?? null, setFocus, setFocusId };
}

/**
 * Keeps the project filter, saved across visits. Returns the filter and its setter.
 */
function useRepoFilter(): [string | null, (id: string | null) => void] {
  const [repoFilter, setRepoFilter] = useState<string | null>(() =>
    getLocalStorage<string | null>(FILTER_KEY, null),
  );
  const pick = useCallback((id: string | null) => {
    setRepoFilter(id);
    setLocalStorage(FILTER_KEY, id);
  }, []);
  return [repoFilter, pick];
}

/**
 * Returns the row actions that move focus: dismiss hands focus to the next row, and reply-next opens the reply box
 * on the next row that needs the user.
 */
function useListActions(
  flat: NowItem[],
  needs: NowItem[],
  hide: (item: NowItem) => void,
  setReplyFor: React.Dispatch<React.SetStateAction<string | null>>,
  setFocusId: (id: string | null) => void,
) {
  const dismiss = useCallback(
    (item: NowItem) => {
      const at = flat.indexOf(item);
      const next = flat[at + 1] ?? flat[at - 1];
      const hadFocus = Boolean(
        document.activeElement?.closest(`li[data-task-id="${CSS.escape(item.task.id)}"]`),
      );
      hide(item);
      setReplyFor((cur) => (cur === item.task.id ? null : cur));
      if (!next) return;
      setFocusId(next.task.id);
      const link = () =>
        document.querySelector<HTMLElement>(`li[data-task-id="${CSS.escape(next.task.id)}"] a`);
      if (hadFocus) requestAnimationFrame(() => link()?.focus());
    },
    [flat, hide, setReplyFor, setFocusId],
  );
  const replyNext = useCallback(
    (item: NowItem) => {
      const next = nextNeeds(needs, item.task.id);
      setReplyFor((cur) => (cur === item.task.id ? (next?.task.id ?? null) : cur));
      if (next) setFocusId(next.task.id);
    },
    [needs, setReplyFor, setFocusId],
  );
  return { dismiss, replyNext };
}

type ViewProps = {
  feed: ReturnType<typeof useNowFeed>;
  now: number;
  quota: ReturnType<typeof useQuota>;
  jobs: ReturnType<typeof useJobs>;
  dec: ReturnType<typeof useDecisions>;
  dis: ReturnType<typeof useDismissed>;
  view: ReturnType<typeof buildNowFeed>;
  review: NowItem[];
  folded: number;
  unfold: () => void;
  dv: ReturnType<typeof useDecideView>;
  gists: Map<string, string>;
  focusedId: string | null;
  setFocusId: (id: string | null) => void;
  acts: ReturnType<typeof useRowActions>;
  tiles: Tile[];
  chips: Chip[];
  repoFilter: string | null;
  pickFilter: (id: string | null) => void;
  all: ReturnType<typeof buildNowFeed>;
  bumpDecided: () => void;
  dismiss: (item: NowItem) => void;
  replyNext: (item: NowItem) => void;
  subtitle: string;
};

/**
 * Renders the dashboard: tiles and project chips, then the main column (decision cards, other needs-you rows,
 * review rows) beside the side column (quota, stuck jobs, running agents), which stacks under it on narrow screens.
 */
function NowView(v: ViewProps) {
  const { t } = useTranslation("now");
  const { feed, view, dv, acts, now } = v;
  const repoName = (repoId: string | null | undefined) =>
    repoId ? (feed.repos.get(repoId) ?? null) : null;
  const row = (item: NowItem) => (
    <NowRow
      key={item.task.id}
      item={item}
      repoName={repoName(item.repoId)}
      gist={v.gists.get(item.task.id) ?? null}
      focused={item.task.id === v.focusedId}
      replyOpen={acts.replyFor === item.task.id}
      now={now}
      onDone={() => acts.done(item)}
      onDismiss={() => v.dismiss(item)}
      onToggleReply={(open) => acts.setReplyFor(open ? item.task.id : null)}
      onReply={(text) => acts.reply(item, text)}
      onReplyNext={() => v.replyNext(item)}
      onFocus={() => v.setFocusId(item.task.id)}
    />
  );
  return (
    <PageShell
      title={t("title")}
      subtitle={v.subtitle}
      actions={
        <Button variant="ghost" size="lg" onClick={acts.board} title={t("boardHint")}>
          <IconLayoutKanban /> <span className="hidden sm:inline">{t("board")}</span>
        </Button>
      }
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-2 pb-24 pt-3 sm:px-6 sm:pt-6">
        {/* the topbar drops its subtitle on phones, so the counts repeat here */}
        <p className="px-3 text-sm font-medium sm:hidden">{v.subtitle}</p>
        <StatTiles tiles={v.tiles} />
        <FilterChips chips={v.chips} value={v.repoFilter} onChange={v.pickFilter} />
        {feed.status === "loading" ? (
          <LoadingRows />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="flex min-w-0 flex-col gap-5">
              {dv.cards.length === 0 && dv.needs.length === 0 && (
                <AllClear running={view.running.length} />
              )}
              <DecisionsBand
                decisions={dv.cards}
                repoOf={(id) => repoName(dv.repoOfTask.get(id))}
                focusId={v.focusedId}
                now={now}
                onSend={v.dec.send}
                onSkip={(d) => v.dec.skip(d, t("skipReason"))}
                onSent={v.bumpDecided}
                onFocus={v.setFocusId}
                onOpen={(d) => acts.openTask(d.taskId)}
              />
              <Band
                id="now-needs"
                title={t("bandNeeds")}
                count={dv.needs.length}
                tone="text-warning"
              >
                {dv.needs.map(row)}
              </Band>
              <Band
                id="now-review"
                title={t("bandReview")}
                count={view.review.length}
                tone="text-info"
                action={<ReadDoneAll items={view.review} onDone={acts.doneMany} />}
              >
                {v.review.map(row)}
                {v.folded > 0 && <UnfoldRow count={v.folded} onClick={v.unfold} />}
              </Band>
            </div>
            <aside className="flex min-w-0 flex-col gap-5">
              <QuotaStrip accounts={v.quota} now={now} />
              {v.jobs && v.jobs.stuck.length > 0 && <JobsBand jobs={v.jobs.stuck} />}
              <Band id="now-running" title={t("bandRunning")} count={view.running.length}>
                {view.running.map(row)}
              </Band>
            </aside>
            <div className="lg:col-span-2">
              <Footer
                rest={view.restCount}
                dismissed={v.all.dismissedCount}
                onBoard={acts.board}
                onRestore={v.dis.restoreAll}
              />
            </div>
          </div>
        )}
      </div>
    </PageShell>
  );
}

/**
 * Renders the Now page.
 */
export function NowPageClient() {
  const { t } = useTranslation("now");
  const feed = useNowFeed();
  const now = useNow();
  const quota = useQuota();
  const jobs = useJobs();
  const dec = useDecisions();
  const [decided, bumpDecided] = useDecidedToday();
  const dis = useDismissed(feed.workspaceId, feed.tasks);
  const [repoFilter, pickFilter] = useRepoFilter();
  const chips = useChips(feed.tasks, feed.repos, dis.dismissed);
  const view = useMemo(
    () => buildNowFeed(feed.tasks, repoFilter, dis.dismissed),
    [feed.tasks, repoFilter, dis.dismissed],
  );
  const { review, folded, unfold } = useReviewFold(view.review);
  const dv = useDecideView(dec.decisions, view, review, feed.tasks, repoFilter);
  const gists = useReportGists(review);
  const { focus, focusedId, setFocus, setFocusId } = useRowFocus(dv.nav);
  const acts = useRowActions(feed);
  const tiles = useTiles(dv.cards, dv.needs, view, decided, now);
  const all = useMemo(
    () => buildNowFeed(feed.tasks, null, dis.dismissed),
    [feed.tasks, dis.dismissed],
  );
  useAttentionBadge(dec.decisions.length + uncovered(all.needs, dec.decisions).length);
  const { dismiss, replyNext } = useListActions(
    dv.flat,
    dv.needs,
    dis.dismiss,
    acts.setReplyFor,
    setFocusId,
  );
  useNowKeys({ items: dv.nav, focus, setFocus, ...acts, dismiss });

  const subtitle =
    feed.status === "error"
      ? t("offline")
      : pendingLine(pendingCounts(view, jobs)) || t("allQuiet");
  const v: ViewProps = {
    feed,
    now,
    quota,
    jobs,
    dec,
    dis,
    view,
    review,
    folded,
    unfold,
    dv,
    gists,
    focusedId,
    setFocusId,
    acts,
    tiles,
    chips,
    repoFilter,
    pickFilter,
    all,
    bumpDecided,
    dismiss,
    replyNext,
    subtitle,
  };
  return <NowView {...v} />;
}
