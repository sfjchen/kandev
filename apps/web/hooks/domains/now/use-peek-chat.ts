/**
 * Loads the recent conversation of the session the Now screen's peek shows, refetching when that session's state
 * moves (a new reply, a new question), retrying a failed read every 5 s, and keeping the last good read while the next
 * one loads. Only the newest request may land, so a slow older read never overwrites a newer one.
 */
import { useEffect, useRef, useState } from "react";
import { fetchRecentChat, type PeekMessage } from "@/lib/now/now-api";

const RETRY_MS = 5_000;

/**
 * Returns the session's recent chat (oldest first), or null until the first read lands.
 */
export function usePeekChat(sessionId: string | null, mark: string): PeekMessage[] | null {
  const [state, setState] = useState<{ sid: string; msgs: PeekMessage[] } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const gen = useRef(0);
  useEffect(() => {
    if (!sessionId) return;
    const mine = ++gen.current;
    const ctl = new AbortController();
    let retry: ReturnType<typeof setTimeout> | undefined;
    fetchRecentChat(sessionId, ctl.signal).then(
      (msgs) => {
        if (mine === gen.current) setState({ sid: sessionId, msgs });
      },
      () => {
        if (mine === gen.current && !ctl.signal.aborted)
          retry = setTimeout(() => setAttempt((n) => n + 1), RETRY_MS);
      },
    );
    return () => {
      ctl.abort();
      clearTimeout(retry);
    };
  }, [sessionId, mark, attempt]);
  if (!sessionId) return [];
  return state?.sid === sessionId ? state.msgs : null;
}
