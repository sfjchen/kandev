/**
 * Tests the asks read from an agent's final report: the Asks section, a closing question, what makes no card, and
 * the reply text.
 */
import { describe, expect, it } from "vitest";
import { asksReply, hasBareOptions, isQuickAsk, reportDecision } from "./asks";
import { defaultPicks, toAnswers } from "./decide";
import type { NowItem } from "./now-feed";

const item = {
  task: { id: "t", title: "Tuning checkup", primary_session_id: "s" },
} as unknown as NowItem;

/**
 * Reads a report's card, or null when it asks nothing.
 */
function card(content: string, answered = false) {
  return reportDecision(item, {
    id: "m1",
    content,
    createdAt: "2026-12-27T18:17:00Z",
    answered,
  });
}

/**
 * Returns the option labels of a card's first question.
 */
function labels(content: string) {
  return card(content)?.questions[0].question.options.map((o) => o.label);
}

const SECTION = `**Bar 2 is too high.** 3 of 4 skips had problems.

**Asks**
1. **Lower the review bar to 1?**
   - Lower it (Recommended) - Pro - catches 3 more · Con - 5 more reviews
   - Keep 2 - Pro - no change
2. End the handoff test?
   - End it (Recommended)
     - Pro - no data in 2 weeks
     - Con - no verdict
   - Keep it

**Log**
- nothing else?`;

describe("an Asks section", () => {
  it("gives 1 question per numbered item with its options and picks", () => {
    const d = card(SECTION)!;
    expect(d.pendingId).toBe("report:m1");
    expect(d.questions.map((x) => x.question.options.length)).toEqual([2, 2]);
    expect(d.questions.map((x) => x.rec)).toEqual(["o1", "o1"]);
    expect(d.questions[1].question.options[0].description).toBe(
      "Pro - no data in 2 weeks · Con - no verdict",
    );
    expect(d.context).toBe("Bar 2 is too high. 3 of 4 skips had problems.");
    expect(isQuickAsk(d)).toBe(false);
  });
  it("sends 1 line per question", () => {
    const d = card(SECTION)!;
    const picks = { ...defaultPicks(d), a2: { text: "wait a week" } };
    expect(asksReply(d, toAnswers(d, picks)!)).toBe(
      "- **Lower the review bar to 1?** → Lower it\n- End the handoff test? → wait a week",
    );
  });
  it("reads an unnumbered ask, a heading with a colon, and a question without options", () => {
    expect(labels("## Asks\nWhich lane first?\n- Games\n- Site")).toEqual(["Games", "Site"]);
    expect(labels("**Asks:**\n1. Push it?")).toEqual([]);
    expect(labels("Asks\n1. Should I push it?")).toEqual(["Yes", "No"]);
  });
  it("drops code marks from labels, which show as plain text", () => {
    expect(labels("**Asks**\n1. Which?\n   - Delete `logs`\n   - Keep")).toEqual([
      "Delete logs",
      "Keep",
    ]);
  });
  it("stops at a status line after the options", () => {
    const d = card("Done.\n\n**Asks**\n1. Ship?\n   - Ship\n   - Wait\n\nReview gate: skipped.")!;
    expect(d.questions[0].question.options[1]).toMatchObject({ label: "Wait", description: "" });
  });
  it("reads bare bullets as questions", () => {
    const d = card(
      "Done.\n\n**Your call**\n- Pleasanton rent - cut to $3,995?\n- Remove the box?\n\nEnd.",
    )!;
    expect(d.questions).toHaveLength(2);
  });
  it("ignores one inside a code block", () => {
    expect(card("Done.\n\n```md\n**Asks**\n1. Push?\n```")).toBeNull();
  });
});

describe("a closing question", () => {
  it("gets Yes and No, with the list it names as context", () => {
    const d = card(
      "**Verdict.** Lower it.\n\n**Proposals**\n1. Lower the bar\n2. End the test\n\nGate skipped.\n\nApprove 1-2?",
    )!;
    expect(d.questions[0].question.options.map((o) => o.label)).toEqual(["Yes", "No"]);
    expect(d.questions[0].rec).toBeNull();
    expect(d.context).toContain("1. Lower the bar");
    expect(hasBareOptions(d)).toBe(true);
  });
  it("keeps the sentence before a bare Should I", () => {
    const d = card("Done.\n\nI can clear the groups. Should I?")!;
    expect(d.questions[0].question.prompt).toBe("I can clear the groups. Should I?");
    expect(d.questions[0].question.options).toHaveLength(2);
  });
  it("is found before a trailing status line", () => {
    expect(labels("Did it.\n\nSame block is in `history.md`. Approve 1-3?  Gate skipped.")).toEqual(
      ["Yes", "No"],
    );
  });
  it("keeps only the answer box when it offers alternatives or asks which", () => {
    expect(labels("Done.\n\nShould I run step 1 now, or wait?")).toEqual([]);
    expect(labels("Done.\n\nWhich fix first?")).toEqual([]);
  });
});

it("leaves a sign-off after bare asks out of the last question", () => {
  const d = card(
    "Done.\n\n**Your call**\n- Cut rent?\n- Remove the box.\n\nPer the run I skipped the gate.",
  )!;
  expect(d.questions.map((x) => x.question.prompt)).toEqual(["Cut rent?", "Remove the box."]);
});
it("makes no card for an empty Asks section or a question the agent answers itself", () => {
  expect(card("Done.\n\n**Asks**\n- None\n\nGate skipped.")).toBeNull();
  expect(card("What does this mean? The key expired.")).toBeNull();
  expect(card("How do you run it? `npm test`.")).toBeNull();
});
it("shows a whole list whose items blank lines set apart", () => {
  const d = card("Verdict.\n\n1. Drop A\n\n2. Drop B\n\nApprove 1-2?")!;
  expect(d.context).toBe("1. Drop A\n\n2. Drop B");
});

it("makes no card for a plain report, a rhetorical question, an early question or an answered one", () => {
  expect(card("Fixed the bug. All tests pass.")).toBeNull();
  expect(card("Why did it fail? The key expired.")).toBeNull();
  expect(card("Should I stop?\n\nNo.\n\nI went on.\n\nDone.\n\nAll good.")).toBeNull();
  expect(card("Approve?", true)).toBeNull();
});
