/**
 * Turns the asks an agent leaves at the end of its final report into the same decision cards a blocking question
 * gets, for every agent vendor and without holding the agent up. An "Asks" section gives questions with options; a
 * report that only ends in a question gets Yes and No, or just the answer box. Pure functions only.
 */
import type { ClarificationAnswer, ClarificationQuestion } from "@/lib/types/http";
import { cleanLabel, recommendedOption, reportGist, type Decision } from "./decide";
import type { NowItem } from "./now-feed";

/** The agent's newest chat message in a session, and whether the user wrote after it. */
export type Report = { id: string; content: string; createdAt: string; answered: boolean };

/** What a report asks: its questions and the part of the report they refer to. */
type Asks = { questions: ClarificationQuestion[]; context: string };

const HEAD =
  /^\s*(?:#{1,6}\s+)?(?:\*\*|__)?\s*(?:asks?(?: for you)?|your call)\s*:?\s*(?:\*\*|__)?\s*:?\s*$/i;
const ANY_HEAD = /^(?:#{1,6}\s+\S|(?:\*\*|__)[^*_]+(?:\*\*|__)\s*:?\s*$)/;
const NUMBERED = /^\s{0,3}\d+[.)]\s+(.*)$/;
const BULLET = /^(\s*)[-*+]\s+(.*)$/;
/** How a sentence that wants an answer starts, so a rhetorical question elsewhere makes no card. */
const ASKS =
  /^(?:approve|ok(?:ay)? (?:to|if|with)|want me|do you|would you|should (?:i|we)|shall (?:i|we)|(?:can|may) i|is it ok|which|what|who|where|when|how (?:should|do|many|much))\b/i;
const YES_NO =
  /^(?:approve|ok(?:ay)? (?:to|if|with)|want me|do you want|would you like|should (?:i|we)|shall (?:i|we)|(?:can|may) i|is it ok)\b/i;
/** What an agent writes in an Asks section it had no use for. */
const NONE = /^\W*(?:none|nothing|n\/a|no asks?)\b[^?]*$/i;
/** Only the last paragraphs can hold a closing question; reports often add a status line after it. */
const TAIL_PARAGRAPHS = 3;

/**
 * Blanks fenced code out of a report, keeping its line count, so a shell comment never reads as a heading or an ask.
 */
function withoutCode(md: string): string {
  let fence = "";
  return md
    .split("\n")
    .map((line) => {
      const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1] ?? "";
      if (!fence && !mark) return line;
      if (!fence) fence = mark;
      else if (mark.startsWith(fence)) fence = "";
      return "";
    })
    .join("\n");
}

/**
 * Splits "**Label** (Recommended) - Pro - x · Con - y" into its label and description. A label ends at the first
 * spaced dash or colon.
 */
function toOption(text: string, i: number) {
  const plain = text.replace(/\*\*|__|`/g, "").trim();
  const at = /\s+[-–]\s+|:\s+/.exec(plain);
  return {
    option_id: `o${i + 1}`,
    label: at ? plain.slice(0, at.index).trim() : plain,
    description: at ? plain.slice(at.index + at[0].length).trim() : "",
  };
}

/**
 * Builds a question, adding Yes and No when the agent gave no options and the wording takes them. A question that
 * offers alternatives ("this or that") keeps only the answer box, since Yes would say nothing.
 */
function toQuestion(prompt: string, options: string[], i: number): ClarificationQuestion {
  const plain = prompt.replace(/\*\*|__/g, "").trim();
  const yesNo = options.length === 0 && YES_NO.test(plain) && !/\bor\b/i.test(plain);
  // i18n-exempt: these labels are the answer the agent reads
  const labels = yesNo ? ["Yes", "No"] : options;
  return { id: `a${i + 1}`, title: "", prompt: prompt.trim(), options: labels.map(toOption) };
}

/**
 * Joins a nested line onto an option: as the start of its description, else as 1 more point.
 */
function describe(option: string, line: string): string {
  return `${/\s[-–]\s|:\s/.test(option) ? " · " : " - "}${line.trim()}`;
}

type Draft = { prompt: string[]; options: string[]; indent: number };

/**
 * Adds 1 line of a question's body to it: a bullet starts an option, a deeper bullet or line adds to the last one,
 * and text before any option belongs to the prompt.
 */
function addLine(q: Draft, line: string): void {
  const [, indent, text] = BULLET.exec(line) ?? [];
  const last = q.options.length - 1;
  if (text !== undefined && last < 0) q.indent = indent.length;
  if (text !== undefined && indent.length <= q.indent) q.options.push(text);
  else if (last >= 0) q.options[last] += describe(q.options[last], text ?? line);
  else q.prompt.push(line.trim());
}

/**
 * Cuts an Asks section where plain text returns to the margin after its list (a status line, a sign-off), either past
 * a blank line or right under an indented option, and drops the blank lines.
 */
function askLines(section: string[]): string[] {
  const out: string[] = [];
  let blank = false;
  for (const line of section) {
    if (!line.trim()) {
      blank = true;
      continue;
    }
    const plain = /^\S/.test(line) && !BULLET.test(line) && !NUMBERED.test(line);
    const inList = out.some((l) => BULLET.test(l) || NUMBERED.test(l));
    if (plain && inList && (blank || /^\s+[-*+]\s/.test(out[out.length - 1]))) break;
    out.push(line);
    blank = false;
  }
  return out;
}

/**
 * Reads the questions of an Asks section: 1 per numbered item with its bullets as options, 1 per bullet when it is
 * only bullets, or 1 for the whole section otherwise. An item that says there is nothing to ask is dropped.
 */
function sectionQuestions(section: string[]): ClarificationQuestion[] {
  const lines = askLines(section);
  const numbered = lines.some((l) => NUMBERED.test(l));
  const item = !numbered && BULLET.test(lines[0] ?? "") ? /^[-*+]\s+(.*)$/ : NUMBERED;
  const qs: Draft[] = [];
  for (const line of lines) {
    const start = item.exec(line);
    if (start) qs.push({ prompt: [start[1]], options: [], indent: 0 });
    else if (qs.length) addLine(qs[qs.length - 1], line);
    // Text above a numbered list introduces it; without a list it is the question.
    else if (!numbered) qs.push({ prompt: [line.trim()], options: [], indent: 0 });
  }
  return qs
    .map((q) => ({ ...q, text: q.prompt.join(" ") }))
    .filter((q) => !NONE.test(q.text))
    .map((q, i) => toQuestion(q.text, q.options, i));
}

/**
 * Reads the last Asks section of a report, up to the next heading, or null when there is none.
 */
function sectionAsks(md: string): Asks | null {
  const lines = md.split("\n");
  const at = lines.findLastIndex((l) => HEAD.test(l));
  if (at < 0) return null;
  const rest = lines.slice(at + 1);
  const end = rest.findIndex((l) => ANY_HEAD.test(l));
  const questions = sectionQuestions(end < 0 ? rest : rest.slice(0, end));
  return questions.length ? { questions, context: reportGist(md) } : null;
}

/**
 * Returns the numbered list closest to the report's end, which a closing "Approve 1-3?" refers to, or "". Items set
 * apart by blank lines count as 1 list.
 */
function lastList(paras: string[]): string {
  const listed = paras.map((p) => p.split("\n").some((l) => NUMBERED.test(l)));
  const end = listed.lastIndexOf(true);
  const start = listed.lastIndexOf(false, end) + 1;
  return end < 0 ? "" : paras.slice(start, end + 1).join("\n\n");
}

/**
 * Finds the sentence of a paragraph that wants an answer. A yes-or-no ask may have a status line after it, but any
 * other question must end the paragraph, since text after "What does this mean?" is its answer.
 */
function askIndex(sentences: string[]): number {
  const last = sentences.length - 1;
  return sentences.findLastIndex((raw, i) => {
    const s = raw.trim();
    return s.endsWith("?") && (YES_NO.test(s) || (i === last && ASKS.test(s)));
  });
}

/**
 * Reads a closing question from the last paragraphs of a report without an Asks section, or null when none asks for
 * an answer. A question about numbered items carries that list as its context.
 */
function closingAsk(md: string): Asks | null {
  const paras = md.split(/\n\s*\n/).filter((p) => p.trim());
  for (const para of paras.slice(-TAIL_PARAGRAPHS).reverse()) {
    const sentences = para
      .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, "")
      .replace(/\*\*|__/g, "")
      .split(/(?<=[.!?])\s+|\n+/)
      .filter((s) => s.trim());
    const at = askIndex(sentences);
    if (at < 0) continue;
    // A bare "Should I?" only makes sense with the sentence it follows.
    const bare = /^\w+ \w+\?$/.test(sentences[at].trim()) && !/\d/.test(sentences[at]);
    const ask = bare && at > 0 ? `${sentences[at - 1].trim()} ${sentences[at]}` : sentences[at];
    const context = (/\d/.test(ask) && lastList(paras)) || reportGist(md);
    const question = toQuestion(sentences[at], [], 0);
    return { questions: [{ ...question, prompt: ask.trim() }], context };
  }
  return null;
}

/**
 * Builds the decision card for what a review task's report asks, or null when it asks nothing or the user already
 * wrote back. The card's id follows the message, so a new report is a new card.
 */
export function reportDecision(item: NowItem, report: Report): Decision | null {
  const sessionId = item.task.primary_session_id;
  if (!sessionId || report.answered) return null;
  const md = withoutCode(report.content);
  const asks = sectionAsks(md) ?? closingAsk(md);
  if (!asks) return null;
  return {
    pendingId: `report:${report.id}`,
    taskId: item.task.id,
    sessionId,
    title: item.task.title,
    context: asks.context,
    createdAt: report.createdAt,
    detached: false,
    questions: asks.questions.map((question) => ({ question, rec: recommendedOption(question) })),
    messages: [],
    reportId: report.id,
  };
}

/**
 * Formats the card's answers as the chat message the agent gets, 1 line per question.
 */
export function asksReply(d: Decision, answers: ClarificationAnswer[]): string {
  return d.questions
    .map(({ question: q }) => {
      const a = answers.find((x) => x.question_id === q.id);
      const opt = q.options.find((o) => o.option_id === a?.selected_options?.[0]);
      return `- ${q.prompt} → ${a?.custom_text ?? cleanLabel(opt?.label ?? "")}`;
    })
    .join("\n");
}

/**
 * Reports whether picking an option sends right away (with the usual Undo): the card comes from a report and holds 1
 * question, so there is nothing else to fill in.
 */
export function isQuickAsk(d: Decision): boolean {
  return Boolean(d.reportId) && d.questions.length === 1;
}

/**
 * Reports whether a quick card's options are bare labels, so it shows them all instead of folding them.
 */
export function hasBareOptions(d: Decision): boolean {
  return isQuickAsk(d) && d.questions[0].question.options.every((o) => !o.description);
}
