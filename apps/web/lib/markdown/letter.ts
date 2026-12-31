/**
 * Tells a drafted message (an email or text an agent wrote in a code fence) from code, so it can be shown as a
 * letter with normal type and wrapping instead of a monospace block.
 */

/** Fence languages that hold plain writing. */
const PLAIN = /^(?:|text|txt|plaintext|plain|md|markdown|email|message)$/i;
/** A greeting on the first line, or after a subject line: "Hi Ann,", "Dear Dr. Lee,", "Hello!". */
const GREETING =
  /^\s*(?:(?:\*\*)?subject(?:\*\*)?\s*[-:][^\n]*\n+)?(?:hi|hello|hey|dear|good (?:morning|afternoon|evening))\b[^\n,!]{0,60}[,!]/i;

/**
 * Reports whether a fenced block is a drafted message.
 */
export function isLetter(text: string, lang: string | null | undefined): boolean {
  return PLAIN.test(lang ?? "") && GREETING.test(text);
}
