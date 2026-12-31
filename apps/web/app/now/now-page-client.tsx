/**
 * The Now screen, laid out as a decision dashboard: stat tiles, then decision cards for every pending agent
 * question (with the agent's pick pre-selected, pros and cons, and 1-key sending), then the other tasks that need
 * the user, finished work to review with each agent's report gist, and a side column with quota, running agents and
 * stuck jobs. Everything else stays behind the Board link.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { IconLayoutKanban } from "@tabler/icons-react";
import { Button } from "@kandev/ui/button";
import { PageShell } from "@/components/page-shell";
import { useNowFeed } from "@/hooks/domains/now/use-now-feed";
import { useDismissed } from "@/hooks/domains/now/use-dismissed";
import { useJobs, useQuota, useVendorAccounts } from "@/hooks/domains/now/use-meters";
import { useDecisions } from "@/hooks/domains/now/use-decisions";
import { useAllDecisions, useGists } from "@/hooks/domains/now/use-all-decisions";
import { useReviewList } from "@/hooks/domains/now/use-review-list";
import { useRowActions } from "@/hooks/domains/now/use-row-actions";
import { getLocalStorage, setLocalStorage } from "@/lib/local-storage";
import {
  buildNowFeed,
  countByRepo,
  nextNeeds,
  type Dismissed,
  type NowItem,
} from "@/lib/now/now-feed";
import type { RepeatGroup } from "@/lib/now/repeats";
import type { QuotaAccount } from "@/lib/now/quota";
import { pendingCounts, pendingLine } from "@/lib/now/pending";
import { cn } from "@/lib/utils";
import { NowRow, projectHue } from "./now-row";
import {
  AllClear,
  Band,
  Footer,
  JobsBand,
  LoadingRows,
  UnfoldRow,
  BacklogBand,
  ConfirmAll,
  DecisionsBand,
  GridAll,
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
import { ownedElsewhere } from "@/lib/now/now-keys";
import { NowPeek, PeekSheet, useExpanded, usePeekState, useWide } from "./now-peek";
import { decisionNavId, type Decision } from "@/lib/now/decide";

const FILTER_KEY = "kandev.now.repoFilter";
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
  peek: (item: NowItem) => void;
  expand: (id: string) => void;
};

/**
 * Binds j/k (or arrows) to move, Enter or Space to peek, o to open, r to reply, e to mark done, x to dismiss and b for the board.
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
  peek,
  expand,
}: KeyActions) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (ownedElsewhere(e)) return;
      const cur = items[focus]?.item;
      // A focused decision card owns every key but moving and the board.
      if (!cur && !MOVE_KEYS.has(e.key)) return;
      // Moving drops DOM focus too, so Enter cannot press a button on the row left behind.
      const move = (i: number) => {
        (document.activeElement as HTMLElement | null)?.blur();
        const to = Math.min(items.length - 1, Math.max(0, i));
        setFocus(to);
        if (items[to] && !items[to].item) expand(items[to].id);
      };
      const acts: Record<string, () => void> = {
        j: () => move(focus + 1),
        ArrowDown: () => move(focus + 1),
        k: () => move(focus - 1),
        ArrowUp: () => move(focus - 1),
        Enter: () => cur && peek(cur),
        " ": () => cur && peek(cur),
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
  }, [items, focus, setFocus, open, done, dismiss, toggleReply, board, peek, expand]);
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
  quota: QuotaAccount[];
  jobs: ReturnType<typeof useJobs>;
  dec: ReturnType<typeof useDecisions>;
  dis: ReturnType<typeof useDismissed>;
  view: ReturnType<typeof buildNowFeed>;
  review: ReturnType<typeof useReviewList>;
  dv: ReturnType<typeof useDecideView>;
  decisions: Decision[];
  asks: ReturnType<typeof useAllDecisions>["asks"];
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
  wide: boolean;
  pageRef: React.RefObject<HTMLDivElement | null>;
  pk: ReturnType<typeof usePeekState>;
  onSent: (d: Decision) => void;
  expandedId: string | null;
  expand: (id: string) => void;
};

type RowRepeats = React.ComponentProps<typeof NowRow>["repeats"];
type RowFn = (item: NowItem, repeats?: RowRepeats) => React.ReactNode;

/**
 * Returns the function that renders 1 task row with its actions wired to the view's handlers.
 */
function rowRenderer(v: ViewProps, repoName: (repoId: string | null | undefined) => string | null) {
  const { acts, now } = v;
  return (item: NowItem, repeats?: RowRepeats) => (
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
      onPeek={() => v.pk.peek(item.task.id)}
      onGrid={() => v.acts.grid([item.task.id])}
      repeats={repeats}
    />
  );
}

/**
 * Renders 1 review entry: the newest run, and when unfolded its earlier runs with a button that moves them all to
 * Done.
 */
function ReviewGroup({ g, v, row }: { g: RepeatGroup; v: ViewProps; row: RowFn }) {
  const { t } = useTranslation("now");
  const count = g.earlier.length;
  if (count === 0) return row(g.lead);
  const open = v.review.isOpen(g);
  const unread = g.earlier.filter((i) => i.unread).length;
  return (
    <>
      {row(g.lead, { count, unread, open, toggle: () => v.review.toggle(g) })}
      {open && (
        <li className="ml-4 border-l pl-2">
          <ul className="space-y-0.5">{g.earlier.map((i) => row(i))}</ul>
          <div className="flex px-3 py-1">
            <ConfirmAll
              count={count}
              label={t("doneEarlier", { count })}
              ask={t(unread ? "doneEarlierUnreadAsk" : "doneEarlierAsk", { count, unread })}
              confirm={t("doneConfirm")}
              onConfirm={() => v.acts.doneMany(g.earlier)}
            />
          </div>
        </li>
      )}
    </>
  );
}

/**
 * Renders the status column: AI accounts, stuck jobs and running agents.
 */
function StatusColumn({ v, row }: { v: ViewProps; row: RowFn }) {
  const { t } = useTranslation("now");
  return (
    <>
      <QuotaStrip accounts={v.quota} now={v.now} />
      {v.jobs && v.jobs.stuck.length > 0 && <JobsBand jobs={v.jobs.stuck} />}
      <Band
        id="now-running"
        title={t("bandRunning")}
        count={v.view.running.length}
        action={<GridAll items={v.view.running} onOpen={v.acts.grid} />}
      >
        {v.view.running.map((i) => row(i))}
      </Band>
    </>
  );
}

/**
 * Collects what the peek looks entries up in.
 */
function peekSources(v: ViewProps, repoName: (repoId: string | null | undefined) => string | null) {
  return {
    decisions: v.decisions,
    items: [...v.dv.flat, ...v.view.backlog],
    tasks: v.feed.tasks,
    repoName,
    repoOfTask: v.dv.repoOfTask,
  };
}

/**
 * Collects the row actions the peek offers.
 */
function peekActs(v: ViewProps) {
  return {
    done: v.acts.done,
    start: v.acts.start,
    archive: v.acts.archive,
    dismiss: v.dismiss,
    reply: v.acts.reply,
  };
}

/**
 * Renders the queue column: the all-clear note, decision cards, other needs-you rows, review rows and backlog, plus
 * the status sections when the page is too narrow for a side column.
 */
function Queue({
  v,
  row,
  repoName,
}: {
  v: ViewProps;
  row: RowFn;
  repoName: (repoId: string | null | undefined) => string | null;
}) {
  const { t } = useTranslation("now");
  const { view, dv, acts, now } = v;
  return (
    <div className="flex min-w-0 flex-col gap-5">
      {dv.cards.length === 0 && dv.needs.length === 0 && <AllClear running={view.running.length} />}
      <DecisionsBand
        decisions={v.decisions}
        shown={dv.shown}
        repoOf={(id) => repoName(dv.repoOfTask.get(id))}
        focusId={v.focusedId}
        now={now}
        onSend={(d, answers, late) =>
          d.reportId ? v.asks.send(d, answers) : v.dec.send(d, answers, late)
        }
        onSkip={(d) => (d.reportId ? v.asks.skip(d) : v.dec.skip(d, t("skipReason")))}
        onSent={v.onSent}
        onFocus={v.setFocusId}
        onOpen={(d) => acts.openTask(d.taskId)}
        onPeek={(d) => v.pk.peek(decisionNavId(d.pendingId))}
        expandedId={v.expandedId}
        onExpand={v.expand}
      />
      <Band
        id="now-needs"
        title={t("bandNeeds")}
        count={dv.needs.length}
        tone="text-warning"
        action={<GridAll items={dv.needs} onOpen={v.acts.grid} />}
      >
        {dv.needs.map((i) => row(i))}
      </Band>
      <Band
        id="now-review"
        title={t("bandReview")}
        count={v.review.total}
        tone="text-info"
        action={<ReadDoneAll items={view.review} onDone={acts.doneMany} />}
      >
        {v.review.shown.map((g) => (
          <ReviewGroup key={g.lead.task.id} g={g} v={v} row={row} />
        ))}
        {v.review.folded > 0 && <UnfoldRow count={v.review.folded} onClick={v.review.unfold} />}
      </Band>
      <BacklogBand
        items={view.backlog}
        repoName={repoName}
        now={now}
        onStart={acts.start}
        onArchive={acts.archive}
        onPeek={(i) => v.pk.peek(i.task.id)}
      />
      {!v.wide && <StatusColumn v={v} row={row} />}
    </div>
  );
}

/**
 * Renders the dashboard: tiles and project chips, then the queue (decision cards, other needs-you rows, review rows,
 * backlog). A page at least 960px wide gets a sticky side column with the peek of the focused entry over the status
 * (AI accounts, stuck jobs, running agents); a narrower one (phone, half-screen window) stacks the status under the
 * queue and opens the peek as a sheet.
 */
function NowView(v: ViewProps) {
  const { t } = useTranslation("now");
  const { feed, view, acts, now } = v;
  const repoName = (repoId: string | null | undefined) =>
    repoId ? (feed.repos.get(repoId) ?? null) : null;
  const row = rowRenderer(v, repoName);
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
      <div
        ref={v.pageRef}
        className="mx-auto flex w-full max-w-[100rem] flex-col gap-4 px-2 pb-24 pt-3 sm:px-6 sm:pt-6"
      >
        {/* the topbar drops its subtitle on phones, so the counts repeat here */}
        <p className="px-3 text-sm font-medium sm:hidden">{v.subtitle}</p>
        <StatTiles tiles={v.tiles} />
        <FilterChips chips={v.chips} value={v.repoFilter} onChange={v.pickFilter} />
        {feed.status === "loading" ? (
          <LoadingRows />
        ) : (
          <div
            className={cn("grid gap-6", v.wide && "grid-cols-[minmax(0,1fr)_minmax(24rem,42%)]")}
          >
            <Queue v={v} row={row} repoName={repoName} />
            {v.wide && (
              <aside className="sticky top-4 flex max-h-[calc(100dvh-7rem)] min-w-0 flex-col gap-5 [&>*]:shrink-0 self-start overflow-y-auto overscroll-contain pr-1">
                <NowPeek
                  id={v.pk.peekId}
                  src={peekSources(v, repoName)}
                  acts={peekActs(v)}
                  now={now}
                />
                <StatusColumn v={v} row={row} />
              </aside>
            )}
            <div className={cn(v.wide && "col-span-2")}>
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
      <PeekSheet
        open={v.pk.sheet}
        onClose={v.pk.close}
        id={v.pk.peekId}
        src={peekSources(v, repoName)}
        acts={peekActs(v)}
        now={now}
      />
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
  const claude = useQuota();
  const vendors = useVendorAccounts();
  const quota = useMemo(() => [...(claude ?? []), ...vendors], [claude, vendors]);
  const jobs = useJobs();
  const dec = useDecisions();
  const [decided, bumpDecided] = useDecidedToday();
  const dis = useDismissed(feed.workspaceId, feed.tasks);
  const [repoFilter, pickFilter] = useRepoFilter();
  const chips = useChips(feed.tasks, feed.repos, dis.dismissed);
  const base = useMemo(
    () => buildNowFeed(feed.tasks, repoFilter, dis.dismissed),
    [feed.tasks, repoFilter, dis.dismissed],
  );
  const all = useMemo(
    () => buildNowFeed(feed.tasks, null, dis.dismissed),
    [feed.tasks, dis.dismissed],
  );
  const { reports, asks, decisions, view } = useAllDecisions(feed, base, all, dec.decisions);
  const review = useReviewList(view.review);
  const gists = useGists(review.leads, reports);
  const dv = useDecideView(decisions, view, review.rows, feed.tasks, repoFilter);
  const { focus, focusedId, setFocus, setFocusId } = useRowFocus(dv.nav);
  const acts = useRowActions(feed);
  const tiles = useTiles(dv.cards, dv.needs, view, { decided, now, review: review.total });
  useAttentionBadge(decisions.length + uncovered(all.needs, dec.decisions).length);
  const { dismiss, replyNext } = useListActions(
    dv.flat,
    dv.needs,
    dis.dismiss,
    acts.setReplyFor,
    setFocusId,
  );
  const pageRef = useRef<HTMLDivElement>(null);
  const wide = useWide(pageRef);
  const pk = usePeekState(focusedId, wide, setFocusId);
  const { expandedId, expand, setExpanded } = useExpanded(dv.cards, setFocusId);
  useNowKeys({
    items: dv.nav,
    focus,
    setFocus,
    ...acts,
    dismiss,
    peek: (i) => pk.peek(i.task.id),
    expand: setExpanded,
  });
  const onSent = useCallback(
    (d: Decision) => {
      bumpDecided();
      // Serial deciding: focus moves on to the next entry once a card's answer is out.
      const at = dv.nav.findIndex((e) => e.id === decisionNavId(d.pendingId));
      const next = dv.nav[at + 1] ?? dv.nav[at - 1];
      if (at >= 0 && next) setFocusId(next.id);
      if (next && !next.item) setExpanded(next.id);
    },
    [bumpDecided, dv.nav, setFocusId],
  );

  const askCount = dv.cards.filter((d) => d.reportId).length;
  const subtitle =
    feed.status === "error"
      ? t("offline")
      : pendingLine({ ...pendingCounts(view, jobs, askCount), review: review.total }) ||
        t("allQuiet");
  const v: ViewProps = {
    feed,
    now,
    quota,
    jobs,
    dec,
    dis,
    view,
    review,
    dv,
    decisions,
    asks,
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
    wide,
    pageRef,
    pk,
    onSent,
    expandedId,
    expand,
  };
  return <NowView {...v} />;
}
