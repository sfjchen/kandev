/**
 * Tests that a bare "/" and "/now" open the Now screen while any query keeps the board.
 */
import { describe, expect, it } from "vitest";
import { resolveSpaRoute } from "./spa-routes";

describe("Now route", () => {
  it("opens Now for a bare root and /now", () => {
    expect(resolveSpaRoute("/", new URLSearchParams()).kind).toBe("now");
    expect(resolveSpaRoute("/now", new URLSearchParams()).kind).toBe("now");
  });

  it("keeps the board for the overview link and board queries", () => {
    expect(resolveSpaRoute("/", new URLSearchParams("home=overview")).kind).toBe("kanban");
    expect(resolveSpaRoute("/", new URLSearchParams("workflowId=w")).kind).toBe("kanban");
  });
});
