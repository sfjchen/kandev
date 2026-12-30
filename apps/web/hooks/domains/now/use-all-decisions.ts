/**
 * Joins everything the Now screen asks the user to decide, and reads the report gists its review rows show.
 */
import { useMemo } from "react";
import type { NowFeedState } from "./use-now-feed";
import { isFresh, useReportAsks } from "./use-report-asks";
import { useReports } from "./use-reports";
import type { Report } from "@/lib/now/asks";
import { reportGist, sortDecisions, type Decision } from "@/lib/now/decide";
import { withoutAsked, type NowFeed, type NowItem } from "@/lib/now/now-feed";

/**
 * Joins the blocking questions with the asks in finished reports into 1 list, oldest first. A review row whose report
 * asks something shows as its card instead, until it is answered or skipped.
 */
export function useAllDecisions(
  feed: Pick<NowFeedState, "reply">,
  base: NowFeed,
  all: NowFeed,
  blocking: Decision[],
) {
  const fresh = useMemo(() => all.review.filter(isFresh), [all.review]);
  const reports = useReports(fresh);
  const asks = useReportAsks(fresh, reports, feed.reply);
  const decisions = useMemo(
    () => sortDecisions([...blocking, ...asks.decisions]),
    [blocking, asks.decisions],
  );
  const view = useMemo(
    () =>
      withoutAsked(
        base,
        asks.decisions.map((d) => d.taskId),
      ),
    [base, asks.decisions],
  );
  return { reports, asks, decisions, view };
}

/**
 * Returns task id to report gist for the shown review rows, reading only the reports too old for the asks to have.
 */
export function useGists(review: NowItem[], fresh: Map<string, Report>): Map<string, string> {
  const old = useReports(useMemo(() => review.filter((i) => !isFresh(i)), [review]));
  return useMemo(
    () => new Map([...old, ...fresh].map(([id, r]) => [id, reportGist(r.content)])),
    [old, fresh],
  );
}
