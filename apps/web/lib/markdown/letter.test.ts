/**
 * Tests telling a drafted message from code.
 */
import { expect, it } from "vitest";
import { isLetter } from "./letter";

it("takes greetings in plain fences, with or without a subject line", () => {
  for (const s of [
    "Hi Ann,\n\nThanks!",
    "Dear Dr. Lee,\nx",
    "Hello!\nx",
    "Subject: Lease\n\nHi Mom,\nx",
  ])
    expect(isLetter(s, null)).toBe(true);
  expect(isLetter("Hi Ann,\nx", "text")).toBe(true);
});

it("leaves code and logs alone", () => {
  expect(isLetter("Hi Ann,\nx", "python")).toBe(false);
  for (const s of ["high, low = 1, 2", "npm test\nHi,", "hi there\nplain", "history, x"])
    expect(isLetter(s, "")).toBe(false);
});
