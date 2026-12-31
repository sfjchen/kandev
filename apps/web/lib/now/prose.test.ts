/**
 * Tests the layout of agents' plain text on the Now screen: the question leads, no word is lost, and text with its
 * own lines stays as written.
 */
import { expect, it } from "vitest";
import { asBullets, layoutPrompt, opening, sentences } from "./prose";

it("splits sentences, but not at short forms, brackets, quotes, code or versions", () => {
  expect(sentences("Ship v1.2 now. See St. Louis (ok. fine) first! Then `a. b` ends.")).toEqual([
    "Ship v1.2 now.",
    "See St. Louis (ok. fine) first!",
    "Then `a. b` ends.",
  ]);
  expect(sentences("An open (bracket. Still splits.")).toEqual([
    "An open (bracket.",
    "Still splits.",
  ]);
});

it("puts the question first and drops only a pick the badge already says", () => {
  const p = "Test sent at 10:40 PM. Did it reach you? My pick - Got it.";
  expect(layoutPrompt(p, "Got it")).toEqual({
    ask: "Did it reach you?",
    facts: ["Test sent at 10:40 PM."],
  });
  expect(layoutPrompt(p).facts).toContain("My pick - Got it.");
  const why = "Ship? My pick - Got it, since it is late.";
  expect(layoutPrompt(why, "Got it").facts).toEqual(["My pick - Got it, since it is late."]);
  for (const s of [
    "No question here. Just facts.",
    "Line 1?\n- a\n- b",
    "Only this?",
    "Deploy to prod? This can't be undone! Sure you don't want staging first?",
    "Should I email Dr. Lee at 3 p.m. today?",
  ])
    expect(layoutPrompt(s)).toEqual({ ask: s, facts: [] });
});

it("bullets only a long single paragraph and keeps every word", () => {
  const long = "This is a fact with some words. ".repeat(8).trim();
  const out = asBullets(long);
  expect(out.split("\n")).toHaveLength(8);
  expect(out.replace(/^- /gm, "").replace(/\n/g, " ")).toBe(long);
  expect(asBullets("Short. Text.")).toBe("Short. Text.");
  expect(asBullets(`${long}\n\nMore`)).toBe(`${long}\n\nMore`);
});

it("opening reads past a heading or a lead-in to what the report says", () => {
  expect(opening("1 item needs you:\n\n- **A** broke\n- B\n\nMore")).toBe(
    "1 item needs you:\n**A** broke\n· B",
  );
  expect(opening("## Result\n\nIt works.\n\nMore")).toBe("It works.");
  expect(opening("Done:")).toBe("Done:");
  expect(opening("")).toBe("");
});

it("keeps list numbers with their items and stays fast on hostile text", () => {
  const p = "Options: 1. keep it 2. drop it. Which one?";
  expect(layoutPrompt(p)).toEqual({
    ask: "Which one?",
    facts: ["Options: 1. keep it 2. drop it."],
  });
  const t0 = performance.now();
  sentences("(a. ".repeat(20_000));
  sentences(`${"(a. ".repeat(20_000)})`);
  expect(performance.now() - t0).toBeLessThan(1500);
});
