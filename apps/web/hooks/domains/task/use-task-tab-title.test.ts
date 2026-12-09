/**
 * Tests the task tab title status and format.
 */
import { describe, expect, it } from "vitest";
import { tabStatus, taskTabTitle } from "./use-task-tab-title";

describe("tabStatus", () => {
  it("prefers needs input over working and shows nothing when idle", () => {
    expect(tabStatus({ state: "RUNNING" }, true)).toBe("Needs input");
    expect(tabStatus({ state: "WAITING_FOR_INPUT" }, false)).toBe("Needs input");
    expect(tabStatus({ state: "RUNNING" }, false)).toBe("Working");
    expect(tabStatus({ state: "COMPLETED", foreground_activity: "background" }, false)).toBe(
      "Working",
    );
    expect(tabStatus({ state: "COMPLETED" }, false)).toBeNull();
    expect(tabStatus(undefined, false)).toBeNull();
  });

  it("reads the whole task, so another session's work or question shows on any session's tab", () => {
    expect(tabStatus({ state: "WAITING_FOR_INPUT" }, false, { has_running_session: true })).toBe(
      "Working",
    );
    expect(tabStatus({ state: "RUNNING" }, false, { pending_action: "permission" })).toBe(
      "Needs input",
    );
  });

  it("formats the title with the status first", () => {
    expect(taskTabTitle("Working", "Fix login", "[dev] Kandev")).toBe(
      "Working · Fix login · [dev] Kandev",
    );
    expect(taskTabTitle(null, " ", "Kandev")).toBe("Kandev");
  });
});
