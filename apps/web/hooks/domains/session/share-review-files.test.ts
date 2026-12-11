/**
 * Tests that rebuilt review file lists keep unchanged file objects and arrays.
 */
import { describe, expect, it } from "vitest";
import type { ReviewFile } from "@/components/review/types";
import { shareReviewFiles } from "./share-review-files";

/**
 * Builds a review file with fresh nested objects, as each diff rebuild does.
 */
function file(path: string, diff = "@@ -1 +1 @@"): ReviewFile {
  return {
    path,
    diff,
    status: "modified",
    additions: 1,
    deletions: 1,
    staged: false,
    source: "uncommitted",
    unstaged_change: { diff, additions: 1, deletions: 1 },
  } as ReviewFile;
}

describe("shareReviewFiles", () => {
  it("returns the previous array when a rebuild changes nothing", () => {
    const prev = [file("a.ts"), file("b.ts")];
    expect(shareReviewFiles(prev, [file("a.ts"), file("b.ts")])).toBe(prev);
  });

  it("keeps unchanged files and takes the changed one", () => {
    const prev = [file("a.ts"), file("b.ts")];
    const changed = file("b.ts", "@@ -2 +2 @@");
    const out = shareReviewFiles(prev, [file("a.ts"), changed]);
    expect(out).not.toBe(prev);
    expect(out[0]).toBe(prev[0]);
    expect(out[1]).toBe(changed);
  });

  it("returns a new array when files are added or reordered", () => {
    const prev = [file("a.ts"), file("b.ts")];
    const swapped = shareReviewFiles(prev, [file("b.ts"), file("a.ts")]);
    expect(swapped).toEqual([prev[1], prev[0]]);
    expect(swapped).not.toBe(prev);
    expect(shareReviewFiles(prev, [file("a.ts"), file("b.ts"), file("c.ts")])).toHaveLength(3);
  });
});
