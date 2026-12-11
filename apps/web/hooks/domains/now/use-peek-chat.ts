/**
 * Loads the recent conversation of the session the Now screen's peek shows, refetching when that session's state
 * moves (a new reply, a new question) and keeping the last good read while the next one loads.
 */
import { useEffect, useState } from "react";
import { fetchRecentChat, type PeekMessage } from "@/lib/now/now-api";

/**
 * Returns the session's recent chat (oldest first), or null until the first read lands.
 */
export function usePeekChat(sessionId: string | null, mark: string): PeekMessage[] | null {
  const [state, setState] = useState<{ key: string; msgs: PeekMessage[] } | null>(null);
  const key = `${sessionId}:${mark}`;
  useEffect(() => {
    if (!sessionId) return;
    const ctl = new AbortController();
    fetchRecentChat(sessionId, ctl.signal).then(
      (msgs) => setState({ key, msgs }),
      () => {},
    );
    return () => ctl.abort();
  }, [sessionId, key]);
  if (!sessionId) return [];
  return state?.key.startsWith(`${sessionId}:`) ? state.msgs : null;
}
