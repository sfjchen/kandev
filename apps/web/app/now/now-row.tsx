/**
 * 1 row of the Now screen: status glyph, title, project chip, agent, reason and preview, age, the gist of a
 * finished agent's report, and the inline Reply / Done / Open actions. On wider screens review and running rows render as a single compact line, so
 * a long review queue fits on 1 screen; on phones and for rows that need me the details go on a 2nd line, and on phones
 * the buttons go under the text.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  IconAlertTriangle,
  IconArrowBackUp,
  IconCheck,
  IconChevronDown,
  IconClock,
  IconEye,
  IconHourglass,
  IconLoader2,
  IconMessageQuestion,
  IconSend,
  IconShieldCheck,
  IconX,
  IconLayoutGridAdd,
} from "@tabler/icons-react";
import { Button } from "@kandev/ui/button";
import { Textarea } from "@kandev/ui/textarea";
import TaskLink from "@/components/routing/task-link";
import { useSwipeRow } from "@/hooks/use-swipe-row";
import { cn } from "@/lib/utils";
import { canReply, shortAge, type NowItem, type NowReason } from "@/lib/now/now-feed";

type ReasonLook = {
  icon: typeof IconEye;
  label: string;
  tone: string;
  bar: string;
  spin?: boolean;
};

const LOOK: Record<NowReason, ReasonLook> = {
  approval: { icon: IconShieldCheck, label: "Approval", tone: "text-warning", bar: "bg-warning" },
  question: {
    icon: IconMessageQuestion,
    label: "Question",
    tone: "text-warning",
    bar: "bg-warning",
  },
  failed: {
    icon: IconAlertTriangle,
    label: "Failed",
    tone: "text-destructive",
    bar: "bg-destructive",
  },
  blocked: { icon: IconAlertTriangle, label: "Blocked", tone: "text-warning", bar: "bg-warning" },
  review: { icon: IconEye, label: "Review", tone: "text-info", bar: "bg-info" },
  running: {
    icon: IconLoader2,
    label: "Running",
    tone: "text-running",
    bar: "bg-running",
    spin: true,
  },
  queued: {
    icon: IconClock,
    label: "Queued",
    tone: "text-muted-foreground",
    bar: "bg-muted-foreground",
  },
  quota: {
    icon: IconHourglass,
    label: "Limit",
    tone: "text-muted-foreground",
    bar: "bg-muted-foreground",
  },
};

/**
 * Derives a stable hue from a project name so each project keeps 1 color everywhere.
 */
export function projectHue(name: string): number {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

/**
 * Renders a small colored project label.
 */
export function ProjectChip({ name }: { name: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
      <span
        aria-hidden
        className="size-1.5 rounded-full"
        style={{ background: `oklch(0.68 0.13 ${projectHue(name)})` }}
      />
      {name}
    </span>
  );
}

type RowProps = {
  item: NowItem;
  repoName: string | null;
  /** The gist of the agent's final report, shown under a review row. */
  gist: string | null;
  focused: boolean;
  replyOpen: boolean;
  now: number;
  onDone: () => void;
  onDismiss: () => void;
  onToggleReply: (open: boolean) => void;
  onReply: (text: string) => Promise<void>;
  /** Opens the reply box on the next row that needs the user, or closes this one when none is left. */
  onReplyNext: () => void;
  onFocus: () => void;
  /** Shows the task in the peek; a plain click on the title peeks, a modified click opens the task. */
  onPeek: () => void;
  /** Adds the task's chat to the Threads grid. */
  onGrid?: () => void;
  /** Earlier runs of the same task folded behind this row, whether they show, and the toggle. */
  repeats?: { count: number; unread: number; open: boolean; toggle: () => void };
};

/** Grows row buttons to a 44px target on touch screens. */
const TAP = "[@media(pointer:coarse)]:size-11";

/**
 * Shows the inline reply box. With a keyboard, Enter sends and Shift+Enter adds a line; on touch
 * screens Enter adds a line and the button sends. Cmd/Ctrl+Enter sends and moves on to the next row that
 * needs the user. Escape closes. 16px text avoids iOS focus zoom.
 */
export function ReplyBox({
  onReply,
  onClose,
  onNext,
  autoFocus = true,
}: {
  onReply: (text: string) => Promise<void>;
  onClose: () => void;
  onNext: () => void;
  /** Off where the box is always shown (the peek), so it does not take the keys from the queue. */
  autoFocus?: boolean;
}) {
  const { t } = useTranslation("now");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const coarse = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);

  const submit = async (next: boolean) => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    try {
      await onReply(body);
      if (next) onNext();
      else onClose();
    } finally {
      setBusy(false);
    }
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    e.stopPropagation();
    if (e.key === "Escape") onClose();
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    const next = e.metaKey || e.ctrlKey;
    if (!next && coarse) return;
    e.preventDefault();
    void submit(next);
  };
  return (
    <div className="animate-unfold mt-2 flex items-end gap-2 sm:pl-7">
      <Textarea
        ref={ref}
        rows={1}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKey}
        placeholder={t("replyPlaceholder")}
        className="max-h-40 min-h-9 flex-1 resize-none text-base sm:text-sm"
        aria-label={t("replyLabel")}
      />
      <Button
        size="icon-lg"
        className={TAP}
        onClick={() => void submit(false)}
        disabled={busy || !text.trim()}
        aria-label={t("sendReply")}
      >
        {busy ? <IconLoader2 className="motion-safe:animate-spin" /> : <IconSend />}
      </Button>
    </div>
  );
}

/**
 * Renders the "+12 earlier" button that unfolds a repeated task's earlier runs.
 */
function RepeatsButton({ count, unread, open, toggle }: NonNullable<RowProps["repeats"]>) {
  const { t } = useTranslation("now");
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={toggle}
      className="mt-0.5 inline-flex h-6 shrink-0 max-sm:ml-7 items-center gap-1 rounded-full border px-2 text-[11px] tabular-nums text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground [@media(pointer:coarse)]:mt-0 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:px-3"
    >
      {t("earlierRuns", { count })}
      {unread > 0 && (
        <span aria-label={t("unread")} className="size-1.5 shrink-0 rounded-full bg-info" />
      )}
      <IconChevronDown
        aria-hidden
        className={cn("size-3 transition-transform duration-150", open && "rotate-180")}
      />
    </button>
  );
}

/**
 * Renders the right-side action buttons, kept visible on touch screens and on focus.
 */
function RowActions({
  item,
  onDone,
  onDismiss,
  onToggleReply,
  replyOpen,
  onGrid,
}: Pick<RowProps, "item" | "onDone" | "onDismiss" | "onToggleReply" | "replyOpen" | "onGrid">) {
  const { t } = useTranslation("now");
  return (
    <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity max-sm:ml-auto duration-150 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100 [@media(hover:hover)]:group-data-[focused=true]:opacity-100">
      {canReply(item) && (
        <Button
          variant="ghost"
          size="icon-lg"
          className={TAP}
          aria-label={t("replyHint")}
          title={t("replyHint")}
          aria-pressed={replyOpen}
          onClick={(e) => {
            e.stopPropagation();
            onToggleReply(!replyOpen);
          }}
        >
          <IconArrowBackUp />
        </Button>
      )}
      {onGrid && (
        <Button
          variant="ghost"
          size="icon-lg"
          className={TAP}
          aria-label={t("gridHint")}
          title={t("gridHint")}
          onClick={(e) => {
            e.stopPropagation();
            onGrid();
          }}
        >
          <IconLayoutGridAdd />
        </Button>
      )}
      {item.bucket === "review" && (
        <Button
          variant="ghost"
          size="icon-lg"
          aria-label={t("doneHint")}
          title={t("doneHint")}
          className={cn(TAP, "hover:text-success")}
          onClick={(e) => {
            e.stopPropagation();
            onDone();
          }}
        >
          <IconCheck />
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon-lg"
        className={TAP}
        aria-label={t("dismissHint")}
        title={t("dismissHint")}
        onClick={(e) => {
          e.stopPropagation();
          onDismiss();
        }}
      >
        <IconX />
      </Button>
    </div>
  );
}

/**
 * Renders the project chip, the reason label and the preview text on 1 line.
 */
function RowMeta({
  item,
  repoName,
  look,
  now,
  hidePreview = false,
}: {
  item: NowItem;
  repoName: string | null;
  look: ReasonLook;
  now: number;
  /** Drops the preview when the report gist below says more. */
  hidePreview?: boolean;
}) {
  return (
    <>
      <span
        className="shrink-0 text-[11px] tabular-nums text-muted-foreground"
        title={new Date(item.since).toLocaleString()}
      >
        {shortAge(item.since, now)}
      </span>
      {repoName && <ProjectChip name={repoName} />}
      {item.task.primary_agent_name && (
        <span className="shrink-0 text-[11px] text-muted-foreground">
          {item.task.primary_agent_name.replace(/\s*\(.*\)$/, "")}
        </span>
      )}
      {(item.bucket === "needs" || look === LOOK.failed) && (
        <span className={cn("shrink-0 text-[11px] font-medium", look.tone)}>{look.label}</span>
      )}
      {!hidePreview && (
        <span className="min-w-0 truncate text-xs text-muted-foreground">{item.preview}</span>
      )}
    </>
  );
}

/**
 * Shows what letting go of a swipe does, in the space the row uncovers; the icon fills in at the act point.
 */
function SwipeHint({ side }: { side: "left" | "right" }) {
  const Icon = side === "left" ? IconX : IconCheck;
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-y-0 grid w-16 scale-75 place-items-center text-muted-foreground opacity-0 transition-[opacity,scale] duration-150 motion-reduce:transition-none group-data-[armed=true]:scale-110",
        side === "left"
          ? "right-0 group-data-[swipe=left]:opacity-100"
          : "left-0 group-data-[swipe=right]:opacity-100 group-data-[armed=true]:text-success",
      )}
    >
      <Icon className="size-5" />
    </span>
  );
}

/**
 * Renders a row's title, its details line and, for a finished task, the gist of the agent's report.
 */
function RowText({
  item,
  repoName,
  look,
  now,
  gist,
  compact,
}: {
  item: NowItem;
  repoName: string | null;
  look: ReasonLook;
  now: number;
  gist: string | null;
  compact: boolean;
}) {
  const { t } = useTranslation("now");
  return (
    <div className="min-w-0 flex-1">
      <div className="flex items-baseline gap-2">
        <span
          className={cn(
            "line-clamp-2 text-sm sm:line-clamp-1 sm:break-all",
            item.unread || item.bucket === "needs" ? "font-semibold" : "font-medium",
          )}
        >
          {item.task.title}
        </span>
        {item.unread && (
          <span aria-label={t("unread")} className="size-1.5 shrink-0 rounded-full bg-info" />
        )}
        {compact && (
          <span className="hidden min-w-0 shrink-[3] items-baseline gap-2 sm:flex">
            <RowMeta item={item} repoName={repoName} look={look} now={now} />
          </span>
        )}
      </div>
      <div className={cn("mt-0.5 flex min-w-0 items-center gap-2", compact && "sm:hidden")}>
        <RowMeta
          item={item}
          repoName={repoName}
          look={look}
          now={now}
          hidePreview={Boolean(gist) && !item.task.status_summary?.git?.changed_files}
        />
      </div>
      {gist && <p className="mt-1 line-clamp-2 text-xs text-foreground/80">{gist}</p>}
    </div>
  );
}

/**
 * Renders 1 Now row; review and running items use a single dense line from the sm breakpoint up, and every row uses
 * title plus a details line on phones, where 1 line leaves no room for the title. On touch, swiping left dismisses
 * the row and swiping right marks a review done, the same as its buttons.
 */
export function NowRow(props: RowProps) {
  const { item, repoName, focused, replyOpen, now, onFocus } = props;
  // A run that ended on an API error did no work, so it never reads as finished.
  const look = LOOK[props.gist?.startsWith("API Error:") ? "failed" : (item.reason ?? "review")];
  const Icon = look.icon;
  const compact = item.bucket !== "needs" && !props.gist;
  const canDone = item.bucket === "review";
  const swipe = useSwipeRow({
    onLeft: props.onDismiss,
    onRight: canDone ? props.onDone : undefined,
  });
  return (
    <li
      {...swipe}
      data-focused={focused}
      data-task-id={item.task.id}
      className={cn(
        "group relative touch-pan-y overflow-x-clip rounded-md px-3 transition-colors duration-150 motion-safe:animate-in motion-safe:fade-in-0",
        compact ? "py-2.5 sm:py-1.5" : "py-2.5",
        focused ? "bg-muted/70" : "hover:bg-muted/40",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "absolute inset-y-2 left-0 w-0.5 rounded-full",
          look.bar,
          item.bucket === "running" && "opacity-40",
        )}
      />
      <SwipeHint side="left" />
      {canDone && <SwipeHint side="right" />}
      <div className="flex translate-x-(--swipe-x,0px) items-start gap-3 max-sm:flex-wrap max-sm:gap-y-1 transition-[translate] duration-200 ease-out group-data-swipe:transition-none motion-reduce:transition-none">
        <TaskLink
          taskId={item.task.id}
          onFocus={onFocus}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
            e.preventDefault();
            props.onPeek();
          }}
          className="flex min-w-0 flex-1 items-start gap-3 rounded-sm outline-none max-sm:basis-full focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          <Icon
            aria-hidden
            className={cn(
              "mt-0.5 size-4 shrink-0",
              look.tone,
              look.spin && "motion-safe:animate-spin",
            )}
          />
          <RowText
            item={item}
            repoName={repoName}
            look={look}
            now={now}
            gist={props.gist}
            compact={compact}
          />
        </TaskLink>
        {props.repeats && <RepeatsButton {...props.repeats} />}
        <RowActions {...props} />
      </div>
      {replyOpen && (
        <ReplyBox
          onReply={props.onReply}
          onClose={() => props.onToggleReply(false)}
          onNext={props.onReplyNext}
        />
      )}
    </li>
  );
}
