/**
 * Polls the kandev-plugin-meters plugin for the Now header: Claude quota every minute, Codex and Antigravity quota
 * every 2 minutes and detached jobs every 30 s,
 * while the page is visible and right away when it comes back into view. The plugin caches its own reads, so
 * several tabs polling cost no extra Anthropic requests or job scans.
 */
import { useEffect, useMemo, useState } from "react";
import { fetchQuota, type QuotaAccount } from "@/lib/now/quota";
import { fetchJobs, type Jobs } from "@/lib/now/pending";
import { fetchVendors, vendorAccounts } from "@/lib/now/vendors";

/**
 * Returns the latest value of a periodic read, or null until the first one lands. A failed read keeps the last
 * value; a missing plugin never yields one, so its part of the header stays hidden. Only the newest read may
 * land, so a slow poll cannot overwrite a fresher one started on a visibility wake.
 */
function usePoll<T>(read: (signal: AbortSignal) => Promise<T>, everyMs: number): T | null {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    let seq = 0;
    const load = () => {
      if (document.hidden) return;
      const mine = ++seq;
      read(ctl.signal).then(
        (v) => {
          if (mine === seq) setValue(v);
        },
        () => {},
      );
    };
    load();
    const id = setInterval(load, everyMs);
    document.addEventListener("visibilitychange", load);
    return () => {
      ctl.abort();
      clearInterval(id);
      document.removeEventListener("visibilitychange", load);
    };
  }, [read, everyMs]);
  return value;
}

/**
 * Returns each Claude account's plan usage, or null until known.
 */
export function useQuota(): QuotaAccount[] | null {
  return usePoll(fetchQuota, 60_000);
}

/**
 * Returns Codex and Antigravity quota as accounts, or an empty list until known.
 */
export function useVendorAccounts(): QuotaAccount[] {
  const v = usePoll(fetchVendors, 120_000);
  return useMemo(() => vendorAccounts(v), [v]);
}

/**
 * Returns the stuck and running detached jobs, or null until known.
 */
export function useJobs(): Jobs | null {
  return usePoll(fetchJobs, 30_000);
}
