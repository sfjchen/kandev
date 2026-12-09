/**
 * Polls each Claude account's plan usage for the Now header: every minute while the page is visible, and right
 * away when it comes back into view. The plugin caches Anthropic reads, so polling here costs no extra requests.
 */
import { useEffect, useState } from "react";
import { fetchQuota, type QuotaAccount } from "@/lib/now/quota";

const POLL_MS = 60_000;

/**
 * Returns the accounts, or null until the first reading. A failed poll keeps the last reading on screen; a
 * missing plugin never yields one, so the strip stays hidden.
 */
export function useQuota(): QuotaAccount[] | null {
  const [accts, setAccts] = useState<QuotaAccount[] | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    const load = () => {
      if (document.hidden) return;
      fetchQuota(ctl.signal).then(setAccts, () => {});
    };
    load();
    const id = setInterval(load, POLL_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      ctl.abort();
      clearInterval(id);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);
  return accts;
}
