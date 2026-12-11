/**
 * The Now screen's peek: the details of the focused decision or task beside the queue, so the user reads context
 * and acts without opening the task and losing the other decisions. From the top down: title with Open, the key
 * facts (project, agent, state, wait, changes, error), the decision itself when there is one, the actions, the
 * recent conversation (agent replies and the user's messages, no tool calls, long ones folded) and a reply box. Wide
 * screens show it as a column that follows focus; narrower ones open it as a sheet.
 */
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { IconChevronDown, IconExternalLink, IconX } from "@tabler/icons-react";
import { Button } from "@kandev/ui/button";
import { Skeleton } from "@kandev/ui/skeleton";
import TaskLink from "@/components/routing/task-link";
import { ClarificationMarkdown } from "@/components/task/chat/clarification-markdown";
import { usePeekChat } from "@/hooks/domains/now/use-peek-chat";
import type { PeekMessage } from "@/lib/now/now-api";
import { shortAge, type NowTask } from "@/lib/now/now-feed";
import { cn } from "@/lib/utils";
import { ProjectChip, ReplyBox } from "./now-row";

/** What the peek shows: the task, its session and a mark that changes when the session moves on. */
export type PeekTarget = {
  taskId: string;
  title: string;
  sessionId: string | null;
  mark: string;
  task: NowTask | null;
  repoName: string | null;
  /** The state line, e.g. "Asked you a question" or the review preview. */
  status: string;
};

/** A message longer than this folds behind "Show all". */
const FOLD_CHARS = 700;

/**
 * Renders 1 fact as a label over its value, or nothing without a value.
 */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  if (children === null || children === undefined || children === "") return null;
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className="truncate text-xs">{children}</dd>
    </div>
  );
}

/**
 * Formats a task's git changes, e.g. "3 · +40 −2", or "" without any.
 */
function changesOf(task: NowTask | null): string {
  const g = task?.status_summary?.git;
  return g?.changed_files ? `${g.changed_files} · +${g.additions ?? 0} −${g.deletions ?? 0}` : "";
}

/**
 * Returns the task's plain facts: agent, last activity, changes and newest error, each "" when unknown.
 */
function taskFacts(task: NowTask | null, now: number) {
  const s = task?.status_summary;
  const err = s?.active_error ?? s?.task_error ?? s?.turn_error;
  const since = s?.last_activity_at ?? task?.updated_at;
  return {
    agent: (task?.primary_agent_name ?? "").replace(/\s*\(.*\)$/, ""),
    since: since ? shortAge(since, now) : "",
    changes: changesOf(task),
    error: err?.preview ?? "",
  };
}

/**
 * Renders the key facts of the task in a dense 2- or 3-column grid.
 */
function Facts({ t: target, now }: { t: PeekTarget; now: number }) {
  const { t } = useTranslation("now");
  const f = taskFacts(target.task, now);
  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">
      <Fact label={t("factProject")}>
        {target.repoName && <ProjectChip name={target.repoName} />}
      </Fact>
      <Fact label={t("factAgent")}>{f.agent}</Fact>
      <Fact label={t("factState")}>{target.status}</Fact>
      <Fact label={t("factSince")}>{f.since}</Fact>
      <Fact label={t("factChanges")}>{f.changes}</Fact>
      <Fact label={t("factError")}>
        {f.error && <span className="text-destructive">{f.error}</span>}
      </Fact>
    </dl>
  );
}

/**
 * Renders 1 chat message: the agent's as Markdown, the user's as a tinted bubble, folded when long.
 */
function Message({ m }: { m: PeekMessage }) {
  const { t } = useTranslation("now");
  const long = m.content.length > FOLD_CHARS;
  const [open, setOpen] = useState(false);
  const mine = m.author_type === "user";
  return (
    <li className={cn("rounded-lg px-3 py-2 text-[13px]", mine ? "ml-6 bg-muted/60" : "bg-card")}>
      <div className={cn("min-w-0 break-words", long && !open && "line-clamp-6")}>
        <ClarificationMarkdown variant="context">{m.content}</ClarificationMarkdown>
      </div>
      <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
        <span>{mine ? t("you") : t("agent")}</span>
        <span>
          {new Date(m.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
        </span>
        {long && (
          <button
            type="button"
            className="ml-auto hover:text-foreground"
            onClick={() => setOpen((o) => !o)}
          >
            {open ? t("showLess") : t("showAll")}
          </button>
        )}
      </div>
    </li>
  );
}

/**
 * Renders the recent conversation, newest last, with older messages folded behind 1 button.
 */
function Conversation({ msgs }: { msgs: PeekMessage[] | null }) {
  const { t } = useTranslation("now");
  const [all, setAll] = useState(false);
  if (msgs === null)
    return (
      <div className="space-y-2">
        <Skeleton className="h-16 w-full motion-reduce:animate-none" />
        <Skeleton className="h-10 w-4/5 motion-reduce:animate-none" />
      </div>
    );
  if (msgs.length === 0) return <p className="text-xs text-muted-foreground">{t("noChat")}</p>;
  const shown = all ? msgs : msgs.slice(-6);
  return (
    <div className="space-y-2">
      {shown.length < msgs.length && (
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          onClick={() => setAll(true)}
        >
          <IconChevronDown /> {t("olderMessages", { count: msgs.length - shown.length })}
        </Button>
      )}
      <ul className="space-y-2">
        {shown.map((m) => (
          <Message key={m.id} m={m} />
        ))}
      </ul>
    </div>
  );
}

type PaneProps = {
  target: PeekTarget;
  now: number;
  /** The decision card or the row actions, shown above the conversation. */
  children?: ReactNode;
  onReply: ((text: string) => Promise<void>) | null;
  onClose?: () => void;
};

/**
 * Renders the peek for 1 target.
 */
export function PeekPane({ target, now, children, onReply, onClose }: PaneProps) {
  const { t } = useTranslation("now");
  const msgs = usePeekChat(target.sessionId, target.mark);
  const [replyKey, setReplyKey] = useState(0);
  return (
    <div data-testid="now-peek" className="flex min-h-0 flex-col gap-4">
      <div className="flex items-start gap-2">
        <h2 className="min-w-0 flex-1 text-base font-semibold leading-snug">{target.title}</h2>
        <Button asChild variant="ghost" size="sm" title={t("openHint")}>
          <TaskLink taskId={target.taskId}>
            <IconExternalLink /> {t("open")}
          </TaskLink>
        </Button>
        {onClose && (
          <Button variant="ghost" size="icon-lg" onClick={onClose} aria-label={t("closePeek")}>
            <IconX />
          </Button>
        )}
      </div>
      <Facts t={target} now={now} />
      {children}
      <section className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          {t("conversation")}
        </h3>
        <Conversation msgs={msgs} />
      </section>
      {onReply && (
        <ReplyBox
          key={replyKey}
          onReply={onReply}
          onClose={() => setReplyKey((k) => k + 1)}
          onNext={() => setReplyKey((k) => k + 1)}
          autoFocus={false}
        />
      )}
    </div>
  );
}
