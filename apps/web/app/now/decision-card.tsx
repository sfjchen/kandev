/**
 * 1 decision card on the Now screen: an agent's pending question laid out like a decision page, with the agent's
 * pick marked and pre-selected, each option's pros and cons, and 1 button that sends the pick. A sent pick waits 5 s
 * with Undo before it leaves, so a slip costs nothing. The focused card shows every option; the others stay compact.
 * When focused, 1-9 pick an option, Enter sends, s skips, u undoes, Space peeks and o opens the task. A card made
 * from a report's single ask sends as soon as an option is clicked, with the same Undo.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  IconArrowBackUp,
  IconCheck,
  IconChevronDown,
  IconLayoutSidebarRightExpand,
  IconLoader2,
  IconMessageQuestion,
  IconPlayerSkipForward,
  IconPlugConnectedX,
} from "@tabler/icons-react";
import { Button } from "@kandev/ui/button";
import { Input } from "@kandev/ui/input";
import TaskLink from "@/components/routing/task-link";
import { ClarificationMarkdown } from "@/components/task/chat/clarification-markdown";
import { useLateClarificationMessage } from "@/hooks/use-late-clarification-message";
import {
  cleanLabel,
  defaultPicks,
  isOpenEnded,
  optionPoints,
  toAnswers,
  type Decision,
  type DecisionQuestion,
  type Picks,
} from "@/lib/now/decide";
import { hasBareOptions, isQuickAsk } from "@/lib/now/asks";
import { shortAge } from "@/lib/now/now-feed";
import { asBullets, layoutPrompt } from "@/lib/now/prose";
import type {
  ClarificationAnswer,
  ClarificationOption,
  ClarificationQuestion,
} from "@/lib/types/http";
import { cn } from "@/lib/utils";
import { ProjectChip } from "./now-row";
import { ownedElsewhere } from "@/lib/now/now-keys";

/** How long a sent pick waits for Undo before it reaches the agent. */
export const UNDO_MS = 5_000;

type Phase = "idle" | "pending" | "sending" | "error";

type CardProps = {
  decision: Decision;
  /** Outside the project filter: kept mounted so its countdown survives, but not shown and not bulk-accepted. */
  hidden: boolean;
  repoName: string | null;
  focused: boolean;
  now: number;
  /** Bumped by "Accept all picks"; a card whose every question has a pick sends it. */
  acceptAll: number;
  onSend: (
    answers: ClarificationAnswer[],
    late: (a: ClarificationAnswer[]) => Promise<unknown>,
  ) => Promise<void>;
  onSkip: () => Promise<void>;
  onSent: () => void;
  onFocus: () => void;
  onOpen: () => void;
  /** Shows the card's task in the peek (the side column, or a sheet on narrow screens). */
  onPeek: () => void;
  /** The expanded card shows every option; the others stay compact. */
  expanded: boolean;
  onExpand: () => void;
};

/**
 * Renders 1 option as a tall button: number key, label, Pick badge, then pros, cons and notes.
 */
function OptionButton({
  opt,
  n,
  rec,
  selected,
  onPick,
}: {
  opt: ClarificationOption;
  n: number;
  rec: boolean;
  selected: boolean;
  onPick: () => void;
}) {
  const { t } = useTranslation("now");
  const pts = optionPoints(opt.description);
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={selected}
      className={cn(
        "flex min-h-11 flex-col gap-1 rounded-lg border px-3 py-2 text-left text-sm transition-[background-color,border-color,scale] duration-150 active:scale-[0.98] motion-reduce:transition-none",
        selected
          ? "border-primary bg-primary/10 ring-1 ring-primary"
          : "border-border hover:bg-muted/50",
      )}
    >
      <span className="flex items-baseline gap-2">
        {n <= 9 && (
          <kbd className="hidden font-mono text-[11px] text-muted-foreground sm:inline">{n}</kbd>
        )}
        <span className="font-medium">{cleanLabel(opt.label)}</span>
        {rec && (
          <span className="ml-auto shrink-0 rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-semibold text-success">
            {t("agentPick")}
          </span>
        )}
      </span>
      {pts.pros.map((p) => (
        <span key={`+${p}`} className="text-xs text-success">
          + {p}
        </span>
      ))}
      {pts.cons.map((p) => (
        <span key={`-${p}`} className="text-xs text-warning">
          − {p}
        </span>
      ))}
      {pts.notes.map((p) => (
        <span key={`.${p}`} className="text-xs text-muted-foreground">
          {p}
        </span>
      ))}
    </button>
  );
}

/**
 * Lays a question's prompt out ask first, without the "My pick - Label" its badge already says.
 */
function promptOf({ question: q, rec }: DecisionQuestion) {
  return layoutPrompt(
    q.prompt,
    cleanLabel(q.options.find((o) => o.option_id === rec)?.label ?? ""),
  );
}

/**
 * Renders 1 question: what it asks, its facts as bullets, the option grid and, when allowed, an "Other" field.
 */
function QuestionBlock({
  dq,
  pick,
  multi,
  onPick,
}: {
  dq: DecisionQuestion;
  pick: Picks[string] | undefined;
  multi: boolean;
  onPick: (p: Picks[string]) => void;
}) {
  const { t } = useTranslation("now");
  const q = dq.question;
  const answerLabel = q.options.length ? t("otherAnswer") : t("yourAnswer");
  const { ask, facts } = promptOf(dq);
  return (
    <div className="space-y-2">
      {multi && q.title && (
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          {q.title}
        </p>
      )}
      <div className={cn("text-sm", facts.length > 0 && "font-medium")}>
        <ClarificationMarkdown variant="block">{ask}</ClarificationMarkdown>
      </div>
      {facts.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-[13px] text-muted-foreground marker:text-muted-foreground">
          {facts.map((f, i) => (
            <li key={i}>
              <ClarificationMarkdown variant="inline">{f}</ClarificationMarkdown>
            </li>
          ))}
        </ul>
      )}
      {q.options.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          {q.options.map((o, i) => (
            <OptionButton
              key={o.option_id}
              opt={o}
              n={i + 1}
              rec={dq.rec === o.option_id}
              selected={!pick?.text?.trim() && pick?.option === o.option_id}
              onPick={() => onPick({ option: o.option_id })}
            />
          ))}
        </div>
      )}
      {q.allow_custom_text !== false && (
        <Input
          value={pick?.text ?? ""}
          onChange={(e) => onPick({ ...pick, text: e.target.value })}
          onKeyDown={(e) => e.stopPropagation()}
          placeholder={answerLabel}
          aria-label={answerLabel}
          className="h-9 text-base sm:text-sm"
        />
      )}
    </div>
  );
}

/**
 * Holds a card's picks and its send cycle: commit starts the Undo countdown, undo cancels it, and leaving the page
 * mid-countdown sends at once so a pick is never lost.
 */
function useSendCycle(d: Decision, onSend: CardProps["onSend"], onSent: () => void) {
  const [picks, setPicks] = useState<Picks>(() => defaultPicks(d));
  const [phase, setPhase] = useState<Phase>("idle");
  const late = useLateClarificationMessage(d.messages[0]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fire = useRef<() => void>(() => {});
  const live = useRef(picks);
  live.current = picks;
  const ready = toAnswers(d, picks) !== null;

  fire.current = () => {
    timer.current = null;
    const answers = toAnswers(d, live.current);
    if (!answers) return;
    setPhase("sending");
    onSend(answers, (a) => late.send({ messages: d.messages, answers: a })).then(onSent, () =>
      setPhase("error"),
    );
  };
  // A 1-click pick commits before its render lands, so it passes the picks it just set.
  const commit = useCallback(
    (now?: Picks) => {
      if (timer.current || !toAnswers(d, now ?? live.current)) return;
      setPhase("pending");
      timer.current = setTimeout(() => fire.current(), UNDO_MS);
    },
    [d],
  );
  const undo = useCallback(() => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = null;
    setPhase("idle");
  }, []);
  useEffect(
    () => () => {
      if (!timer.current) return;
      clearTimeout(timer.current);
      fire.current();
    },
    [],
  );
  return { picks, setPicks, phase, setPhase, ready, commit, undo };
}

/**
 * Binds the focused card's keys: 1-9 pick an option of the first question without a pick (or the last question),
 * Enter sends, u undoes, s skips and o opens the task.
 */
function useCardKeys(
  focused: boolean,
  d: Decision,
  acts: {
    pickNth: (q: number, n: number) => void;
    commit: () => void;
    undo: () => void;
    skip: () => void;
    open: () => void;
    peek: () => void;
  },
  picks: Picks,
) {
  useEffect(() => {
    if (!focused) return;
    const onKey = (e: KeyboardEvent) => {
      if (ownedElsewhere(e)) return;
      const open = d.questions.findIndex((q) => !picks[q.question.id]);
      const qi = open >= 0 ? open : d.questions.length - 1;
      const keys: Record<string, () => void> = {
        Enter: () => acts.commit(),
        u: acts.undo,
        s: acts.skip,
        " ": acts.peek,
        o: acts.open,
      };
      const act = /^[1-9]$/.test(e.key) ? () => acts.pickNth(qi, Number(e.key) - 1) : keys[e.key];
      if (!act) return;
      e.preventDefault();
      act();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focused, d, acts, picks]);
}

/**
 * Shows the 1-line state that replaces a card while its pick waits for Undo, sends, or failed.
 */
function PhaseLine({
  phase,
  label,
  onUndo,
  onRetry,
}: {
  phase: Phase;
  label: string;
  onUndo: () => void;
  onRetry: () => void;
}) {
  const { t } = useTranslation("now");
  if (phase === "pending")
    return (
      <div className="flex items-center gap-2 text-sm">
        <span className="relative h-1 w-16 overflow-hidden rounded-full bg-muted">
          <span className="absolute inset-y-0 left-0 w-full origin-left animate-drain bg-primary motion-reduce:animate-none" />
        </span>
        <span className="min-w-0 flex-1 truncate">{t("sendingPick", { label })}</span>
        <Button size="sm" variant="outline" onClick={onUndo}>
          <IconArrowBackUp /> {t("undo")}{" "}
          <kbd className="hidden font-mono text-[11px] opacity-60 sm:inline">u</kbd>
        </Button>
      </div>
    );
  if (phase === "sending")
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <IconLoader2 className="size-4 motion-safe:animate-spin" /> {t("sendingNow", { label })}
      </div>
    );
  return (
    <div className="flex items-center gap-2 text-sm text-destructive">
      <span className="flex-1">{t("sendFailed")}</span>
      <Button size="sm" variant="outline" onClick={onRetry}>
        {t("retry")}
      </Button>
    </div>
  );
}

/**
 * Names the picks for the Undo line, e.g. "Got it" or "Got it, Ship now".
 */
function pickSummary(d: Decision, picks: Picks): string {
  return d.questions
    .map(({ question: q }) => {
      const p = picks[q.id];
      return (
        p?.text?.trim() || cleanLabel(q.options.find((o) => o.option_id === p?.option)?.label ?? "")
      );
    })
    .filter(Boolean)
    .join(", ");
}

/**
 * Renders the card header: icon, task title, project, age and an offline tag when the agent dropped off.
 */
function CardHeader({ d, repoName, now }: { d: Decision; repoName: string | null; now: number }) {
  const { t } = useTranslation("now");
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <IconMessageQuestion aria-hidden className="size-4 shrink-0 text-warning" />
      <TaskLink taskId={d.taskId} className="min-w-0 font-semibold hover:underline">
        {d.title}
      </TaskLink>
      {repoName && <ProjectChip name={repoName} />}
      <span
        className="text-[11px] tabular-nums text-muted-foreground"
        title={new Date(d.createdAt).toLocaleString()}
      >
        {t("waiting", { age: shortAge(d.createdAt, now) })}
      </span>
      {d.questions.length > 1 && (
        <span className="text-[11px] text-muted-foreground">
          {t("questionCount", { count: d.questions.length })}
        </span>
      )}
      {Boolean(d.earlier) && (
        <span className="text-[11px] text-muted-foreground" title={t("earlierAsksHint")}>
          {t("earlierAsks", { count: d.earlier })}
        </span>
      )}
      {d.detached && (
        <span
          className="inline-flex items-center gap-1 text-[11px] text-muted-foreground"
          title={t("detachedHint")}
        >
          <IconPlugConnectedX className="size-3" /> {t("detached")}
        </span>
      )}
    </div>
  );
}

/**
 * Renders a card's idle body. Expanded (the focused card): the context, every question with its option grid, and
 * the actions. Compact (the rest): the question in 2 lines and the agent's pick with its first pro, 1 click from
 * sending, so a queue of cards reads at a glance.
 */
function CardBody(p: {
  d: Decision;
  expanded: boolean;
  picks: Picks;
  ready: boolean;
  setPicks: React.Dispatch<React.SetStateAction<Picks>>;
  onCommit: (picks?: Picks) => void;
  onSkip: () => void;
  onExpand: () => void;
  onPeek: () => void;
}) {
  const { t } = useTranslation("now");
  const { d, setPicks } = p;
  const quick = isQuickAsk(d);
  const actions = (
    <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1">
      <Button onClick={() => p.onCommit()} disabled={!p.ready} className="min-h-9">
        <IconCheck /> {t(isOpenEnded(d) ? "sendAnswer" : "sendPick")}{" "}
        <kbd className="hidden font-mono text-[11px] opacity-70 sm:inline">↵</kbd>
      </Button>
      {!p.expanded && (
        <Button variant="ghost" onClick={p.onExpand}>
          <IconChevronDown />{" "}
          {t("options", { count: d.questions.reduce((n, q) => n + q.question.options.length, 0) })}
        </Button>
      )}
      <Button variant="ghost" onClick={p.onSkip} title={t(d.reportId ? "skipAskHint" : "skipHint")}>
        <IconPlayerSkipForward /> {t("skip")}
      </Button>
      <Button variant="ghost" onClick={p.onPeek} className="ml-auto" title={t("peekHint")}>
        <IconLayoutSidebarRightExpand /> {t("peek")}
      </Button>
    </div>
  );
  if (!p.expanded)
    return (
      <>
        <p className="mt-2 line-clamp-2 text-sm">
          {d.questions[0] ? plainText(promptOf(d.questions[0]).ask) : ""}
        </p>
        <PickLine d={d} picks={p.picks} />
        {actions}
      </>
    );
  return (
    <>
      {d.context && (
        <div
          className={cn(
            "mt-2 text-[13px] text-muted-foreground",
            d.reportId ? "max-h-60 overflow-y-auto overscroll-contain" : "line-clamp-4",
          )}
        >
          <ClarificationMarkdown variant="context">{asBullets(d.context)}</ClarificationMarkdown>
        </div>
      )}
      <div className="mt-3 space-y-4">
        {d.questions.map((dq) => (
          <QuestionBlock
            key={dq.question.id}
            dq={dq}
            multi={d.questions.length > 1}
            pick={p.picks[dq.question.id]}
            onPick={(pk) => {
              const next = { ...p.picks, [dq.question.id]: pk };
              setPicks(next);
              if (quick && pk.option && pk.text === undefined) p.onCommit(next);
            }}
          />
        ))}
      </div>
      {actions}
    </>
  );
}

/**
 * Renders the compact card's pick lines: exactly what Send pick sends for each question.
 */
function PickLine({ d, picks }: { d: Decision; picks: Picks }) {
  const { t } = useTranslation("now");
  return (
    <ul className="mt-2 space-y-1">
      {d.questions.map(({ question: q, rec }) => (
        <PickItem
          key={q.id}
          q={q}
          rec={rec}
          pick={picks[q.id]}
          noPick={q.options.length ? t("noPick", { count: q.options.length }) : t("needsWords")}
        />
      ))}
    </ul>
  );
}

/**
 * Describes what 1 question will send: the typed answer or the picked option's label, whether it is the user's own
 * choice rather than the agent's pick, and the option's points. Null when nothing is picked.
 */
function pickView(q: ClarificationQuestion, rec: string | null, pick: Picks[string] | undefined) {
  const text = pick?.text?.trim();
  if (text) return { label: text, mine: true, pts: optionPoints("") };
  const opt = q.options.find((o) => o.option_id === pick?.option);
  if (!opt) return null;
  return {
    label: cleanLabel(opt.label),
    mine: opt.option_id !== rec,
    pts: optionPoints(opt.description),
  };
}

/**
 * Renders what 1 question will send: a typed answer, or the picked option (marked as the agent's pick or the user's
 * own) with its first pro and con.
 */
function PickItem({
  q,
  rec,
  pick,
  noPick,
}: {
  q: ClarificationQuestion;
  rec: string | null;
  pick: Picks[string] | undefined;
  noPick: string;
}) {
  const { t } = useTranslation("now");
  const v = pickView(q, rec, pick);
  if (!v) return <li className="text-xs text-muted-foreground">{noPick}</li>;
  const { label, mine, pts } = v;
  const badge = mine ? t("yourPick") : t("agentPick");
  return (
    <li className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-xs">
      <span className="shrink-0 rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-semibold text-success">
        {badge}
      </span>
      <span className="min-w-0 truncate font-medium">{label}</span>
      {pts.pros[0] && <span className="min-w-0 truncate text-success">+ {pts.pros[0]}</span>}
      {pts.cons[0] && <span className="min-w-0 truncate text-warning">− {pts.cons[0]}</span>}
    </li>
  );
}

/**
 * Strips Markdown marks from a prompt for the 2-line compact view.
 */
function plainText(md: string): string {
  return md
    .replace(/\*\*|__|`|^#+\s*/gm, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Renders the decision card.
 */
export function DecisionCard(props: CardProps) {
  const { decision: d, focused, onFocus } = props;
  const cyc = useSendCycle(d, props.onSend, props.onSent);
  const { setPicks, commit, undo, setPhase } = cyc;
  const idle = cyc.phase === "idle";
  const skip = useCallback(() => {
    if (!idle) return;
    setPhase("sending");
    props.onSkip().then(props.onSent, () => setPhase("error"));
  }, [props, setPhase, idle]);
  const pickNth = useCallback(
    (qi: number, n: number) => {
      if (!idle) return;
      const q = d.questions[qi]?.question;
      const o = q?.options[n];
      if (q && o) setPicks((cur) => ({ ...cur, [q.id]: { option: o.option_id } }));
    },
    [d, setPicks, idle],
  );
  const acts = useMemo(
    () => ({ pickNth, commit, undo, skip, open: props.onOpen, peek: props.onPeek }),
    [pickNth, commit, undo, skip, props.onOpen, props.onPeek],
  );
  useCardKeys(focused && cyc.phase !== "sending", d, acts, cyc.picks);
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [focused]);
  const last = useRef(props.acceptAll);
  useEffect(() => {
    if (props.acceptAll === last.current) return;
    last.current = props.acceptAll;
    // Only an untouched card takes the bulk accept, so an edited pick or a typed answer never goes out unseen.
    const untouched = JSON.stringify(cyc.picks) === JSON.stringify(defaultPicks(d));
    if (!props.hidden && cyc.phase === "idle" && untouched && d.questions.every((q) => q.rec))
      commit();
  }, [props.acceptAll, props.hidden, cyc.phase, cyc.picks, d, commit]);

  return (
    <li
      ref={ref}
      hidden={props.hidden}
      data-decision-id={d.pendingId}
      data-focused={focused}
      onFocusCapture={onFocus}
      onPointerDown={onFocus}
      className={cn(
        "rounded-xl border bg-card p-3 shadow-xs transition-colors duration-150 sm:p-4 motion-safe:animate-in motion-safe:fade-in-0",
        focused ? "border-foreground/25" : "border-border",
      )}
    >
      <CardHeader d={d} repoName={props.repoName} now={props.now} />
      {cyc.phase !== "idle" ? (
        <div className="mt-3">
          <PhaseLine
            phase={cyc.phase}
            label={pickSummary(d, cyc.picks)}
            onUndo={undo}
            onRetry={() => setPhase("idle")}
          />
        </div>
      ) : (
        <CardBody
          d={d}
          expanded={props.expanded || hasBareOptions(d) || isOpenEnded(d)}
          picks={cyc.picks}
          ready={cyc.ready}
          setPicks={setPicks}
          onCommit={commit}
          onSkip={skip}
          onExpand={props.onExpand}
          onPeek={props.onPeek}
        />
      )}
    </li>
  );
}
