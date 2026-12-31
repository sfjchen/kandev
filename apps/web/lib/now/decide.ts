/**
 * Turns the agents' pending questions into decision cards for the Now screen: which option the agent recommends,
 * each option's pros and cons, and the answers a 1-click pick sends. Pure functions only, so the cards and the
 * tests share 1 source of truth.
 */
import { opening } from "./prose";
import type { ClarificationInboxBundle } from "@/lib/types/clarification-inbox";
import type {
  ClarificationAnswer,
  ClarificationOption,
  ClarificationQuestion,
  ClarificationRequestMetadata,
  Message,
} from "@/lib/types/http";

/** 1 question of a pending bundle, with the option the agent recommends. */
export type DecisionQuestion = {
  question: ClarificationQuestion;
  /** The recommended option's id, or null when the agent named none. */
  rec: string | null;
};

/** 1 pending bundle as a card: the task it blocks and its questions in order. */
export type Decision = {
  pendingId: string;
  taskId: string;
  sessionId: string;
  title: string;
  context: string;
  createdAt: string;
  /** The agent dropped off; an answer still reaches it as a late reply. */
  detached: boolean;
  questions: DecisionQuestion[];
  /** The bundle's question messages, which a late answer quotes. */
  messages: Message[];
  /** Set when the card comes from a finished agent's report (see asks.ts): the message that holds the asks. */
  reportId?: string;
  /** How many earlier runs of the same task also ask, each shown once the newer one is settled. */
  earlier?: number;
};

/** An option's description split into pros, cons and plain notes. */
export type OptionPoints = { pros: string[]; cons: string[]; notes: string[] };

const REC_LABEL = /\s*[([]\s*(recommended|rec|my pick|pick)\s*[)\]]\s*$/i;
const REC_TEXT =
  /\b(?:my pick|recommended|i recommend|i'd pick|rec)\s*(?:[-:–]|is)\s*["“]?([^\n"”]+)/i;

/**
 * Returns an option label without its "(Recommended)" suffix.
 */
export function cleanLabel(label: string): string {
  return label.replace(REC_LABEL, "").trim();
}

/**
 * Finds the option the agent recommends: a label marked "(Recommended)", else the option named after "My pick -"
 * (or "Recommended:", "I recommend") in the prompt or context. Returns null when neither names an option.
 */
export function recommendedOption(q: ClarificationQuestion, context = ""): string | null {
  const marked = q.options.find((o) => REC_LABEL.test(o.label));
  if (marked) return marked.option_id;
  for (const text of [q.prompt, context]) {
    const named = REC_TEXT.exec(text ?? "")?.[1]
      ?.trim()
      .toLowerCase();
    if (!named) continue;
    const hit = matchOption(q.options, named);
    if (hit) return hit.option_id;
  }
  return null;
}

const WHOLE = /^(?:$|[\s,;:!?)–-]|\.(?:\s|$))/;

/**
 * Matches the text an agent wrote after "My pick -" to an option: an exact label first, then a label the text
 * starts with as a whole phrase (followed by the end, a space, a comma, a colon, a dash or a sentence-ending period),
 * longest first so "Ship now" beats "Ship" and "Node" never matches "Node.js".
 */
function matchOption(opts: ClarificationOption[], named: string): ClarificationOption | null {
  const labels = opts.map((o) => ({ o, l: cleanLabel(o.label).toLowerCase() }));
  const exact = labels.find((x) => x.l === named);
  if (exact) return exact.o;
  const starts = labels
    .filter((x) => x.l && named.startsWith(x.l) && WHOLE.test(named.slice(x.l.length)))
    .sort((a, b) => b.l.length - a.l.length);
  return starts[0]?.o ?? null;
}

const PRO = /^(?:\+|pros?\b\s*[-:–]?|✓|upside\s*[-:–])\s*/i;
const CON = /^(?:−|-(?=\s)|cons?\b\s*[-:–]?|✗|downside\s*[-:–]|risk\s*[-:–])\s*/i;

/**
 * Splits an option description into pros, cons and notes. Parts are separated by " · ", ";", " | " or new lines,
 * and a part starting with "+", "Pro", "✓" is a pro, "−", "- ", "Con", "✗", "Risk" a con.
 */
export function optionPoints(description: string): OptionPoints {
  const pts: OptionPoints = { pros: [], cons: [], notes: [] };
  for (const raw of (description ?? "").split(/\s+·\s+|;\s*|\s+\|\s+|\n+/)) {
    const part = raw.trim();
    if (!part) continue;
    if (PRO.test(part)) pts.pros.push(part.replace(PRO, ""));
    else if (CON.test(part)) pts.cons.push(part.replace(CON, ""));
    else pts.notes.push(part);
  }
  return pts;
}

/**
 * Reads a bundle message's question metadata, or null when the message carries none.
 */
function questionMeta(meta: unknown): ClarificationRequestMetadata | null {
  const m = meta as ClarificationRequestMetadata | null | undefined;
  return m?.question?.id ? m : null;
}

/**
 * Builds a decision card from an inbox bundle, ordering its questions by their index in the bundle. Returns null
 * for a bundle with no readable question.
 */
export function toDecision(b: ClarificationInboxBundle): Decision | null {
  const metas = b.messages
    .map((m) => questionMeta(m.metadata))
    .filter((m): m is ClarificationRequestMetadata => m !== null)
    .sort((a, z) => (a.question_index ?? 0) - (z.question_index ?? 0));
  if (metas.length === 0) return null;
  const context = b.context || metas[0].context || "";
  return {
    pendingId: b.pending_id,
    taskId: b.task_id,
    sessionId: b.session_id,
    title: b.task_title,
    context,
    createdAt: b.created_at,
    detached: metas.some((m) => m.agent_disconnected),
    questions: metas.map((m) => ({
      question: m.question,
      rec: recommendedOption(m.question, context),
    })),
    messages: b.messages,
  };
}

/**
 * Returns a decision card's id in the Now screen's focus order, apart from task ids.
 */
export function decisionNavId(pendingId: string): string {
  return `d:${pendingId}`;
}

/** Picks per question id: an option id, or free text typed for "Other". */
export type Picks = Record<string, { option?: string; text?: string }>;

/**
 * Returns the picks a card starts with: each question's recommended option, so 1 click sends the agent's pick.
 */
export function defaultPicks(d: Decision): Picks {
  const picks: Picks = {};
  for (const q of d.questions) if (q.rec) picks[q.question.id] = { option: q.rec };
  return picks;
}

/**
 * Builds the answers to send, or null while a question has no pick.
 */
export function toAnswers(d: Decision, picks: Picks): ClarificationAnswer[] | null {
  const answers: ClarificationAnswer[] = [];
  for (const { question } of d.questions) {
    const p = picks[question.id];
    const text = p?.text?.trim();
    if (text) answers.push({ question_id: question.id, custom_text: text });
    else if (p?.option) answers.push({ question_id: question.id, selected_options: [p.option] });
    else return null;
  }
  return answers;
}

/**
 * Reports whether every question on the card has a recommendation, so "Accept all picks" can answer it.
 */
export function fullyRecommended(d: Decision): boolean {
  return d.questions.every((q) => q.rec !== null);
}

/**
 * Reports whether the agent gave no options at all, so the card is only an answer box.
 */
export function isOpenEnded(d: Decision): boolean {
  return d.questions.every((q) => q.question.options.length === 0);
}

/**
 * Sorts cards oldest first, so the longest-blocked agent gets its answer first.
 */
export function sortDecisions(ds: Decision[]): Decision[] {
  return [...ds].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

/**
 * Returns the gist of an agent's final report for a review card: its opening lines (see prose.ts), without Markdown
 * marks, cut to about 2 lines.
 */
export function reportGist(content: string, max = 220): string {
  const plain = opening(content ?? "")
    .replace(/^#+\s*/gm, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain;
}
