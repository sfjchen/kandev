/**
 * Reads each Claude account's plan usage from the kandev-plugin-meters plugin for the Now header, and formats
 * its windows. The plugin reads the logins from the macOS Keychain, which the kandev release backend cannot.
 */
import { fetchJson } from "@/lib/api/client";

export type QuotaWindow = { label: string; pct: number; reset_at: string };

export type QuotaAccount = {
  name: string;
  plan?: string;
  windows: QuotaWindow[];
  fetched_at?: string;
  stale?: boolean;
  reason?: "expired" | "limited" | "error";
  error?: string;
  /** A Codex or Antigravity account that cannot take a worker now. */
  short?: boolean;
  /** The vendor worker-quota would send the next worker to. */
  next?: boolean;
};

export const QUOTA_URL = "/api/plugins/kandev-plugin-meters/webhooks/quota";

/**
 * Reads the accounts. Rejects when the plugin is missing or down.
 */
export async function fetchQuota(signal?: AbortSignal): Promise<QuotaAccount[]> {
  const res = await fetchJson<{ accounts?: QuotaAccount[] }>(QUOTA_URL, { init: { signal } });
  return res?.accounts ?? [];
}

/**
 * Formats the time until a reset as its 2 largest units, e.g. "3d 14h", "2h 5m", "45m", or "now" once it passed.
 */
export function countdown(resetAt: string, now: number): string {
  const m = Math.floor((new Date(resetAt).getTime() - now) / 60_000);
  if (!(m > 0)) return "now";
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  if (d > 0) return `${d}d ${h}h`;
  return h > 0 ? `${h}h ${m % 60}m` : `${m}m`;
}

/**
 * Returns the tone a usage share is drawn in: danger from 90%, warning from 75%, else none.
 */
export function pctTone(pct: number): "danger" | "warning" | null {
  if (pct >= 90) return "danger";
  return pct >= 75 ? "warning" : null;
}

/**
 * Splits an account's windows into the main ones (5h and 7d, each with a countdown) and the per-model weekly
 * ones, which share the 7d reset and show only their share.
 */
export function splitWindows(windows: QuotaWindow[]): {
  main: QuotaWindow[];
  models: QuotaWindow[];
} {
  return {
    main: windows.filter((w) => w.label === "5h" || w.label === "7d"),
    models: windows.filter((w) => w.label.startsWith("7d ")),
  };
}
