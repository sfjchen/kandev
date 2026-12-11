/**
 * Supplies the Now screen's decision cards from the Needs-you Inbox slice, which the app shell keeps fresh over
 * the WebSocket, and answers them: a live agent through the clarification endpoint, and a dropped-off agent as a
 * late answer in its chat. Skipping a dropped-off agent's card dismisses it
 * from the inbox. Each action refreshes the inbox, which drops the card once the server agrees.
 */
import { useCallback, useMemo } from "react";
import { useAppStore } from "@/components/state-provider";
import { dismissClarificationInboxBundle } from "@/lib/api/domains/clarification-inbox-api";
import {
  postClarificationBatch,
  postClarificationSkip,
} from "@/hooks/domains/session/use-clarification-group";
import { selectNeedsYouInboxBundles } from "@/lib/state/slices/needs-you-inbox/selectors";
import { sortDecisions, toDecision, type Decision } from "@/lib/now/decide";
import type { ClarificationAnswer } from "@/lib/types/http";

/** Sends a late answer through the card's chat session; see useLateClarificationMessage. */
export type LateSend = (answers: ClarificationAnswer[]) => Promise<unknown>;

/**
 * Returns the pending decisions, oldest first, with send and skip actions that throw when the server refuses.
 */
export function useDecisions() {
  const bundles = useAppStore(selectNeedsYouInboxBundles);
  const bump = useAppStore((s) => s.bumpNeedsYouInboxRefreshTick);
  const decisions = useMemo(
    () => sortDecisions(bundles.map(toDecision).filter((d): d is Decision => d !== null)),
    [bundles],
  );

  const send = useCallback(
    async (d: Decision, answers: ClarificationAnswer[], late: LateSend): Promise<void> => {
      try {
        if (!d.detached) {
          const res = await postClarificationBatch(d.pendingId, answers);
          // Expired means the question closed meanwhile (answered elsewhere or cancelled), so nothing more goes out.
          if (res.state === "ok" || res.state === "expired") return;
          throw new Error("The agent did not take the answer");
        }
        await late(answers);
      } finally {
        bump();
      }
    },
    [bump],
  );

  const skip = useCallback(
    async (d: Decision, reason: string): Promise<void> => {
      try {
        // A dropped-off agent cannot take a skip, so its card leaves the inbox instead.
        const res = d.detached ? null : await postClarificationSkip(d.pendingId, reason);
        if (res?.state === "ok") return;
        if (res && res.state !== "expired") throw new Error("The agent did not take the skip");
        await dismissClarificationInboxBundle(d.pendingId);
      } finally {
        bump();
      }
    },
    [bump],
  );

  return { decisions, send, skip };
}
