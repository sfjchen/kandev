/**
 * The Now screen: 1 glanceable page with what needs the user first, then finished work to
 * review, then a compact list of running agents. Everything else stays behind the Board link.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { IconCircleCheck, IconLayoutKanban } from "@tabler/icons-react";
import { Button } from "@kandev/ui/button";
import { PageShell } from "@/components/page-shell";
import { useToast } from "@/components/toast-provider";
import { useNowFeed } from "@/hooks/domains/now/use-now-feed";
import { useDismissed } from "@/hooks/domains/now/use-dismissed";
import { useJobs, useQuota } from "@/hooks/domains/now/use-meters";
import { useRouter } from "@/lib/routing/client-router";
import { linkToTask, linkToTaskOverview } from "@/lib/links";
import { getLocalStorage, setLocalStorage } from "@/lib/local-storage";
import { buildNowFeed, countByRepo, type Dismissed, type NowItem } from "@/lib/now/now-feed";
import { pendingCounts, pendingLine, type StuckJob } from "@/lib/now/pending";
import { cn } from "@/lib/utils";
import { NowRow, projectHue } from "./now-row";
import { QuotaStrip } from "./quota-strip";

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
    const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (count > 0) void nav.setAppBadge?.(count).catch(() => {});
    else void nav.clearAppBadge?.().catch(() => {});
  }, [count]);
}

type KeyActions = {
  items: NowItem[];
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
 * Skips typing targets, dialogs, held keys and Enter on links or buttons, which act on their own.
 */
function useNowKeys({ items, focus, setFocus, open, done, dismiss, toggleReply, board }: KeyActions) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (el?.closest("input, textarea, select, [contenteditable=true], [role=dialog], [role=menu]")) return;
      if (e.key === "Enter" && el?.closest("button, a")) return;
      const cur = items[focus];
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
function FilterChips({ chips, value, onChange }: { chips: Chip[]; value: string | null; onChange: (id: string | null) => void }) {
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
            "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors duration-150",
            value === c.id ? "border-foreground/20 bg-foreground/5 text-foreground" : "border-transparent text-muted-foreground hover:bg-muted/60",
          )}
        >
          {c.id && <span aria-hidden className="size-1.5 rounded-full" style={{ background: `oklch(0.68 0.13 ${projectHue(c.name)})` }} />}
          {c.id ? c.name : t("all")}
          <span className="tabular-nums opacity-70">{c.active}</span>
          {c.needs > 0 && <span className="tabular-nums font-semibold text-warning">{c.needs}!</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * Renders a titled band of rows, or nothing when it is empty.
 */
function Band({ title, count, tone, children }: { title: string; count: number; tone?: string; children: React.ReactNode }) {
  if (count === 0) return null;
  return (
    <section className="space-y-0.5">
      <h2 className="flex items-center gap-2 px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        <span className={tone}>{title}</span>
        <span className="tabular-nums">{count}</span>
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
      <span>{running > 0 ? t("nothingNeedsYouRunning", { count: running }) : t("nothingNeedsYou")}</span>
    </div>
  );
}

/**
 * Builds the project chips: "All" first, then projects with active work, busiest first.
 */
function useChips(tasks: Parameters<typeof countByRepo>[0], repos: Map<string, string>, dismissed: Dismissed): Chip[] {
  return useMemo(() => {
    const counts = countByRepo(tasks, dismissed);
    const total = [...counts.values()].reduce((n, c) => n + c.active, 0);
    const list: Chip[] = [...counts.entries()]
      .map(([id, c]) => ({ id, name: repos.get(id) ?? "repo", ...c }))
      .sort((a, b) => b.needs - a.needs || b.active - a.active);
    return [{ id: null, name: "All", active: total, needs: list.reduce((n, c) => n + c.needs, 0) }, ...list];
  }, [tasks, repos]);
}

/**
 * Wraps the feed's actions with toasts and navigation for the page.
 */
function useRowActions(feed: ReturnType<typeof useNowFeed>) {
  const router = useRouter();
  const { toast } = useToast();
  const [replyFor, setReplyFor] = useState<string | null>(null);
  const open = useCallback((item: NowItem) => router.push(linkToTask(item.task.id)), [router]);
  const board = useCallback(() => router.push(linkToTaskOverview()), [router]);
  const done = useCallback(
    (item: NowItem) => {
      feed.done(item.task).then(
        () => toast({ title: `Done: ${item.task.title}`, variant: "success" }),
        (err: unknown) => toast({ title: "Could not mark done", description: String(err), variant: "error" }),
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
  const toggleReply = useCallback((item: NowItem) => setReplyFor((cur) => (cur === item.task.id ? null : item.task.id)), []);
  return { open, board, done, reply, replyFor, setReplyFor, toggleReply };
}

/**
 * Lists the stuck detached jobs (ljob, heavy queue) with why each is stuck.
 */
function JobsBand({ jobs }: { jobs: StuckJob[] }) {
  const { t } = useTranslation("now");
  return (
    <Band title={t("bandJobs")} count={jobs.length} tone="text-warning">
      {jobs.map((j, i) => (
        <li key={`${i}:${j.what}`} className="flex flex-wrap items-baseline gap-x-2 rounded-md px-3 py-1.5 text-sm">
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
function Footer({ rest, dismissed, onBoard, onRestore }: { rest: number; dismissed: number; onBoard: () => void; onRestore: () => void }) {
  const { t } = useTranslation("now");
  return (
    <footer className="flex flex-wrap items-center justify-between gap-2 border-t px-3 pt-3 text-xs text-muted-foreground">
      <span className="flex gap-4">
        <button type="button" onClick={onBoard} className="hover:text-foreground">
          {t("restLink", { count: rest })}
        </button>
        {dismissed > 0 && (
          <button type="button" onClick={onRestore} className="hover:text-foreground">
            {t("showDismissed", { count: dismissed })}
          </button>
        )}
      </span>
      <span className="hidden font-mono text-[11px] sm:inline">{t("keysHint")}</span>
    </footer>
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
  const dis = useDismissed(feed.workspaceId, feed.tasks);
  const [repoFilter, setRepoFilter] = useState<string | null>(() => getLocalStorage<string | null>(FILTER_KEY, null));
  const chips = useChips(feed.tasks, feed.repos, dis.dismissed);
  const view = useMemo(() => buildNowFeed(feed.tasks, repoFilter, dis.dismissed), [feed.tasks, repoFilter, dis.dismissed]);
  const flat = useMemo(() => [...view.needs, ...view.review, ...view.running], [view]);
  const [focus, setFocus] = useState(0);
  const acts = useRowActions(feed);
  const all = useMemo(() => buildNowFeed(feed.tasks, null, dis.dismissed), [feed.tasks, dis.dismissed]);
  const allNeeds = all.needs.length;
  useAttentionBadge(allNeeds);
  const { dismiss: hide } = dis;
  const { setReplyFor } = acts;
  const dismiss = useCallback(
    (item: NowItem) => {
      hide(item);
      setReplyFor((cur) => (cur === item.task.id ? null : cur));
    },
    [hide, setReplyFor],
  );
  useNowKeys({ items: flat, focus, setFocus, ...acts, dismiss });
  useEffect(() => setFocus((f) => Math.min(f, Math.max(0, flat.length - 1))), [flat.length]);

  const pickFilter = (id: string | null) => {
    setRepoFilter(id);
    setLocalStorage(FILTER_KEY, id);
  };
  const row = (item: NowItem) => {
    const idx = flat.indexOf(item);
    return (
      <NowRow
        key={item.task.id}
        item={item}
        repoName={item.repoId ? (feed.repos.get(item.repoId) ?? null) : null}
        focused={idx === focus}
        replyOpen={acts.replyFor === item.task.id}
        now={now}
        onDone={() => acts.done(item)}
        onDismiss={() => dismiss(item)}
        onToggleReply={(open) => acts.setReplyFor(open ? item.task.id : null)}
        onReply={(text) => acts.reply(item, text)}
        onFocus={() => setFocus(idx)}
      />
    );
  };

  const subtitle = feed.status === "error" ? t("offline") : pendingLine(pendingCounts(view, jobs)) || t("allQuiet");
  return (
    <PageShell
      title={t("title")}
      subtitle={subtitle}
      actions={
        <Button variant="ghost" size="lg" onClick={acts.board} title={t("boardHint")}>
          <IconLayoutKanban /> <span className="hidden sm:inline">{t("board")}</span>
        </Button>
      }
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-2 pb-24 pt-3 sm:px-6 sm:pt-6">
        {/* the topbar drops its subtitle on phones, so the counts repeat here */}
        <p className="px-3 text-sm font-medium sm:hidden">{subtitle}</p>
        <QuotaStrip accounts={quota} now={now} />
        <FilterChips chips={chips} value={repoFilter} onChange={pickFilter} />
        {feed.status === "loading" ? (
          <div className="px-3 text-sm text-muted-foreground">{t("loading")}</div>
        ) : (
          <>
            {view.needs.length === 0 ? <AllClear running={view.running.length} /> : (
              <Band title={t("bandNeeds")} count={view.needs.length} tone="text-warning">{view.needs.map(row)}</Band>
            )}
            {jobs && jobs.stuck.length > 0 && <JobsBand jobs={jobs.stuck} />}
            <Band title={t("bandReview")} count={view.review.length} tone="text-info">{view.review.map(row)}</Band>
            <Band title={t("bandRunning")} count={view.running.length}>{view.running.map(row)}</Band>
            <Footer rest={view.restCount} dismissed={all.dismissedCount} onBoard={acts.board} onRestore={dis.restoreAll} />
          </>
        )}
      </div>
    </PageShell>
  );
}
