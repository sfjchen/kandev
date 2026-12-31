/**
 * Lays out the plain text agents write for the Now screen: a question first with its facts as bullets under it, and
 * a long paragraph as 1 bullet per sentence. The words never change, only their layout, and text that already has
 * lines is left as the agent wrote it. Pure functions only.
 */

/** Short forms whose period does not end a sentence. */
const SHORT =
  /(?:^|[\s(])(?:st|dr|mr|mrs|ms|ave|apt|no|vs|etc|e\.g|i\.e|approx|inc|jr|sr|\d+|(?:[a-z]\.)*[a-z])\.$/i;
const PICK = /^(?:my pick|recommended|i recommend|i'd pick)\s*(?:[-:–]|is)?\s*["“]?/i;
const PAIRS: Record<string, string> = { "(": ")", "[": "]", "“": "”" };
const CLOSERS = [...Object.values(PAIRS), "`", '"'];
/** A paragraph shorter than this reads fine as it is. */
const LONG = 160;

/**
 * Splits text into sentences. A period inside brackets, quotes or code, or after a short form ("St.", "p.m.") or a list number, does
 * not end one.
 */
export function sentences(text: string): string[] {
  const out: string[] = [];
  const close: string[] = [];
  const last = Object.fromEntries([...CLOSERS].map((c) => [c, text.lastIndexOf(c)]));
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === close[close.length - 1]) close.pop();
    else if (PAIRS[ch]) close.push(PAIRS[ch]);
    else if (ch === "`" || ch === '"') close.push(ch);
    if (!/[.!?]/.test(ch) || !/\s/.test(text[i + 1] ?? "")) continue;
    const part = text.slice(from, i + 1);
    // An unclosed bracket or quote would swallow the rest, so it only counts when its partner is still to come.
    if (CLOSERS.some((c) => last[c] > i && close.includes(c)) || SHORT.test(part.slice(-12)))
      continue;
    out.push(part.trim());
    from = i + 1;
  }
  const rest = text.slice(from).trim();
  return rest ? [...out, rest] : out;
}

/** A question as the card shows it: what to decide, then what it rests on. */
export type Prompt = { ask: string; facts: string[] };

/**
 * Moves a 1-paragraph prompt's question to the front and returns its other sentences as facts. Drops a closing
 * "My pick - Label", since that option already carries the badge; a pick with a reason stays. A prompt with its own
 * lines, without a question, or with more than 1 stays whole, since moving 1 of 2 could change what Yes means.
 */
export function layoutPrompt(prompt: string, pick = ""): Prompt {
  const text = prompt.trim();
  const whole = { ask: text, facts: [] };
  if (text.includes("\n")) return whole;
  const bare = (s: string) =>
    s
      .replace(/[.!"”*]+$/g, "")
      .trim()
      .toLowerCase();
  const all = sentences(text).filter(
    (s) => !pick || !PICK.test(s) || bare(s.replace(PICK, "")) !== bare(pick),
  );
  const asks = all.filter((s) => /\?["”)*]*$/.test(s));
  if (asks.length !== 1) return whole;
  const at = all.indexOf(asks[0]);
  return { ask: all[at], facts: all.filter((_, i) => i !== at) };
}

/**
 * Turns a long single paragraph into a Markdown list, 1 bullet per sentence. Anything with its own lines, or short,
 * is returned unchanged.
 */
export function asBullets(md: string): string {
  const text = md.trim();
  if (text.length < LONG || text.includes("\n")) return md;
  const parts = sentences(text);
  return parts.length < 2 ? md : parts.map((s) => `- ${s}`).join("\n");
}

const BULLET = /^\s*(?:[-*+]|\d+[.)])\s+/;

/**
 * Returns the lines that say what a report is about: its first paragraph, plus the next one when the first is only a
 * heading or a lead-in ("1 item needs you:"). List items are joined with " · ".
 */
export function opening(content: string): string {
  const paras = content.trim().split(/\n\s*\n/);
  const heading = /^#+\s[^\n]*$/.test(paras[0]) && paras.length > 1;
  const from = heading ? 1 : 0;
  const leadIn = /:\W*$/.test(paras[from]) && paras.length > from + 1;
  const lines = paras.slice(from, from + (leadIn ? 2 : 1)).flatMap((p) => p.split("\n"));
  return lines
    .map((l, i) => {
      const next = BULLET.test(l) && i > 0 && BULLET.test(lines[i - 1]);
      return `${next ? "· " : ""}${l.replace(BULLET, "")}`;
    })
    .join("\n");
}
