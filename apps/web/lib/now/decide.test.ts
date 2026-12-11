/**
 * Tests the decision cards: recommendation parsing, pros and cons, default picks and the answers they send.
 */
import { describe, expect, it } from "vitest";
import type { ClarificationInboxBundle } from "@/lib/types/clarification-inbox";
import type { ClarificationQuestion } from "@/lib/types/http";
import {
  cleanLabel,
  defaultPicks,
  optionPoints,
  recommendedOption,
  reportGist,
  toAnswers,
  toDecision,
} from "./decide";

/**
 * Builds a question with 2 options and the given prompt and labels.
 */
function q(prompt: string, labels = ["Got it", "Didn't arrive"]): ClarificationQuestion {
  return {
    id: "q1",
    title: "t",
    prompt,
    options: labels.map((label, i) => ({ option_id: `o${i + 1}`, label, description: "" })),
  };
}

describe("recommendedOption", () => {
  it("prefers a label marked (Recommended)", () => {
    expect(recommendedOption(q("My pick - Got it", ["Got it", "Ship it (Recommended)"]))).toBe(
      "o2",
    );
  });
  it("reads My pick from the prompt", () => {
    expect(recommendedOption(q("Did this reach your phone? My pick - Got it."))).toBe("o1");
  });
  it("reads the pick from the context when the prompt has none", () => {
    expect(recommendedOption(q("Which one?"), "Recommended: Didn't arrive")).toBe("o2");
  });
  it("matches the longest label the pick starts with", () => {
    expect(recommendedOption(q("My pick - Ship now, since CI passed", ["Ship", "Ship now"]))).toBe(
      "o2",
    );
  });
  it("matches whole labels only", () => {
    expect(recommendedOption(q("My pick - Node.js", ["Node", "Node.js"]))).toBe("o2");
    expect(recommendedOption(q("My pick - Maintain it", ["Main", "Other"]))).toBeNull();
    expect(recommendedOption(q("My pick - Main. It is faster", ["Main", "Other"]))).toBe("o1");
  });
  it("returns null when no option is named", () => {
    expect(recommendedOption(q("My pick - something else"))).toBeNull();
    expect(recommendedOption(q("Which?"))).toBeNull();
  });
});

describe("optionPoints", () => {
  it("splits pros, cons and notes", () => {
    expect(optionPoints("Pro - fast · Con - costs $5 · runs on sfjcm1")).toEqual({
      pros: ["fast"],
      cons: ["costs $5"],
      notes: ["runs on sfjcm1"],
    });
    expect(optionPoints("+ cheap; − slower")).toEqual({
      pros: ["cheap"],
      cons: ["slower"],
      notes: [],
    });
  });
  it("keeps hyphenated words as notes", () => {
    expect(optionPoints("Mark done, phone path needs a look").notes).toHaveLength(1);
  });
});

it("cleanLabel drops the recommendation suffix", () => {
  expect(cleanLabel("Ship it (Recommended)")).toBe("Ship it");
});

describe("toDecision and toAnswers", () => {
  const bundle = {
    pending_id: "p",
    task_id: "t",
    session_id: "s",
    session_state: "WAITING_FOR_INPUT",
    task_title: "App failures",
    created_at: "2026-12-04T06:41:53Z",
    context: "",
    messages: [
      {
        metadata: {
          pending_id: "p",
          session_id: "s",
          question: q("2nd? My pick - Got it", ["Got it", "No"]),
          question_index: 1,
        },
      },
      {
        metadata: {
          pending_id: "p",
          session_id: "s",
          question: { ...q("1st?"), id: "q0" },
          question_index: 0,
        },
      },
    ],
  } as unknown as ClarificationInboxBundle;

  it("orders questions and finds picks", () => {
    const d = toDecision(bundle)!;
    expect(d.questions.map((x) => x.question.id)).toEqual(["q0", "q1"]);
    expect(d.questions.map((x) => x.rec)).toEqual([null, "o1"]);
  });
  it("sends nothing until every question has a pick, and free text wins over an option", () => {
    const d = toDecision(bundle)!;
    const picks = defaultPicks(d);
    expect(toAnswers(d, picks)).toBeNull();
    picks.q0 = { option: "o2", text: "  do both " };
    expect(toAnswers(d, picks)).toEqual([
      { question_id: "q0", custom_text: "do both" },
      { question_id: "q1", selected_options: ["o1"] },
    ]);
  });
});

it("reportGist keeps the first paragraph as plain text", () => {
  expect(reportGist("**Done.** See [PR](http://x).\n\nMore")).toBe("Done. See PR.");
  expect(reportGist("a".repeat(300), 10)).toBe(`${"a".repeat(9)}…`);
});
