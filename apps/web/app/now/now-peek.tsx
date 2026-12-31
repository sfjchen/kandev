/**
 * Wires the Now screen's peek: which entry it shows, whether the page is wide enough for a peek column (judged by
 * the page's own width, so a half-screen window or a phone gets the sheet instead), and the pane with the actions
 * that fit the entry. Clicking a card or row, or Space, peeks; on a wide page the peek also follows j/k focus.
 */
import { useCallback, useEffect, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { IconArchive, IconCheck, IconPlayerPlay, IconX } from "@tabler/icons-react";
import { Button } from "@kandev/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@kandev/ui/sheet";
import { ClarificationMarkdown } from "@/components/task/chat/clarification-markdown";
import { decisionNavId, type Decision } from "@/lib/now/decide";
import { asBullets } from "@/lib/now/prose";
import type { NowItem, NowTask } from "@/lib/now/now-feed";
import { PeekPane, type PeekTarget } from "./peek-pane";

/** The page width (px) from which the peek gets its own column beside the queue. */
const WIDE_PX = 960;

/**
 * Reports whether the element is at least WIDE_PX wide, following resizes (window snaps, sidebar toggles).
 */
export function useWide(ref: RefObject<HTMLElement | null>): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const obs = new ResizeObserver(([e]) => setWide(e.contentRect.width >= WIDE_PX));
    obs.observe(el);
    return () => obs.disconnect();
  }, [ref]);
  return wide;
}

/**
 * Holds the peeked entry id and whether its sheet is open. On a wide page the peek follows focus; on a narrow one it
 * opens only on an explicit peek. Returns the id, the sheet state and the peek and close actions.
 */
export function usePeekState(
  focusedId: string | null,
  wide: boolean,
  setFocusId: (id: string) => void,
) {
  const [peekId, setPeekId] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  useEffect(() => {
    if (wide && focusedId) setPeekId(focusedId);
  }, [wide, focusedId]);
  const peek = useCallback(
    (id: string) => {
      setFocusId(id);
      setPeekId(id);
      if (!wide) setSheet(true);
    },
    [wide, setFocusId],
  );
  const close = useCallback(() => setSheet(false), []);
  return { peekId, sheet: sheet && !wide, peek, close };
}

/**
 * Holds which decision card shows every option. It moves only on purpose (j/k onto a card, Options, a sent answer),
 * never on a mouse focus elsewhere, so the list never shifts between a press and its click. Defaults to the oldest
 * card.
 */
export function useExpanded(cards: Decision[], setFocusId: (id: string) => void) {
  const [pick, setExpanded] = useState<string | null>(null);
  const first = cards[0] ? decisionNavId(cards[0].pendingId) : null;
  const expandedId = cards.some((d) => decisionNavId(d.pendingId) === pick) ? pick : first;
  const expand = useCallback(
    (id: string) => {
      setExpanded(id);
      setFocusId(id);
    },
    [setFocusId],
  );
  return { expandedId, expand, setExpanded };
}

type Sources = {
  decisions: Decision[];
  items: NowItem[];
  tasks: NowTask[];
  repoName: (repoId: string | null | undefined) => string | null;
  repoOfTask: Map<string, string | null>;
};

/**
 * Builds what the peek shows for an entry id: a decision card's task or a row's task, or null when the id is gone.
 */
function peekFor(
  id: string | null,
  src: Sources,
  t: (k: string) => string,
): { target: PeekTarget; d: Decision | null; item: NowItem | null } | null {
  if (!id) return null;
  const d = src.decisions.find((x) => decisionNavId(x.pendingId) === id) ?? null;
  if (d) {
    const task = src.tasks.find((x) => x.id === d.taskId) ?? null;
    return {
      d,
      item: null,
      target: {
        taskId: d.taskId,
        title: d.title,
        sessionId: d.sessionId,
        mark: d.pendingId,
        task,
        repoName: src.repoName(src.repoOfTask.get(d.taskId)),
        status: t("statusQuestion"),
      },
    };
  }
  const item = src.items.find((x) => x.task.id === id) ?? null;
  if (!item) return null;
  return {
    d: null,
    item,
    target: {
      taskId: item.task.id,
      title: item.task.title,
      sessionId: item.task.primary_session_id ?? null,
      mark: item.since,
      task: item.task,
      repoName: src.repoName(item.repoId),
      status: item.preview,
    },
  };
}

type Acts = {
  done: (item: NowItem) => void;
  start: (item: NowItem) => void;
  archive: (item: NowItem) => void;
  dismiss: (item: NowItem) => void;
  reply: (item: NowItem, text: string) => Promise<void>;
};

/**
 * Renders the actions that fit a peeked row: Done for review, Start and Archive for backlog, Dismiss otherwise.
 */
function RowPeekActions({ item, acts }: { item: NowItem; acts: Acts }) {
  const { t } = useTranslation("now");
  const backlog = item.bucket === "rest";
  return (
    <div className="flex flex-wrap gap-2">
      {item.bucket === "review" && (
        <Button size="sm" onClick={() => acts.done(item)}>
          <IconCheck /> {t("doneHint")}
        </Button>
      )}
      {backlog && (
        <Button size="sm" onClick={() => acts.start(item)}>
          <IconPlayerPlay /> {t("start")}
        </Button>
      )}
      {backlog && (
        <Button size="sm" variant="ghost" onClick={() => acts.archive(item)}>
          <IconArchive /> {t("archive")}
        </Button>
      )}
      {!backlog && (
        <Button size="sm" variant="ghost" onClick={() => acts.dismiss(item)}>
          <IconX /> {t("dismissHint")}
        </Button>
      )}
    </div>
  );
}

type PeekProps = {
  id: string | null;
  src: Sources;
  acts: Acts;
  now: number;
  onClose?: () => void;
};

/**
 * Renders the peek for the entry, or a hint when nothing is picked. A decision's peek shows its full context above
 * the conversation, since its card in the queue already holds the options.
 */
export function NowPeek({ id, src, acts, now, onClose }: PeekProps) {
  const { t } = useTranslation("now");
  const hit = peekFor(id, src, t);
  if (!hit) return <p className="px-1 text-sm text-muted-foreground">{t("peekEmpty")}</p>;
  const { target, d, item } = hit;
  const reply = item?.task.primary_session_id ? (text: string) => acts.reply(item, text) : null;
  return (
    <PeekPane key={target.taskId} target={target} now={now} onReply={reply} onClose={onClose}>
      {d?.context && (
        <div className="rounded-lg border bg-card px-3 py-2 text-[13px]">
          <ClarificationMarkdown variant="context">{asBullets(d.context)}</ClarificationMarkdown>
        </div>
      )}
      {item && <RowPeekActions item={item} acts={acts} />}
    </PeekPane>
  );
}

/**
 * Renders the peek as a sheet for narrow pages: full width on phones, a 36rem panel from the right otherwise.
 */
export function PeekSheet(p: PeekProps & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation("now");
  // The sheet closes when its entry leaves the queue (answered, done elsewhere) instead of showing an empty pane.
  const live = peekFor(p.id, p.src, t) !== null;
  return (
    <Sheet open={p.open && live} onOpenChange={(o) => !o && p.onClose()}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="overflow-y-auto p-4 pt-[max(1rem,var(--app-top-inset))] data-[side=right]:w-full data-[side=right]:max-w-none data-[side=right]:sm:max-w-xl"
      >
        <SheetTitle className="sr-only">{t("peek")}</SheetTitle>
        <NowPeek {...p} />
      </SheetContent>
    </Sheet>
  );
}
