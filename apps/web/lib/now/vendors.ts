/**
 * Reads Codex and Antigravity quota from the kandev-plugin-meters plugin (its "vendors" webhook, which relays
 * `worker-quota -n -j`) and turns them into the same account shape as the Claude accounts, so the Now screen's AI
 * accounts panel lists all 5 the same way.
 */
import { fetchJson } from "@/lib/api/client";
import type { QuotaAccount } from "./quota";

type VendorWindow = { name: string; left: number | null; reset: number | null };
type Vendor = { ok: boolean; text: string; windows: VendorWindow[] };
export type Vendors = { codex?: Vendor; agy?: Vendor; go?: string | null };

export const VENDORS_URL = "/api/plugins/kandev-plugin-meters/webhooks/vendors";

const NAMES: Record<string, { name: string; plan: string }> = {
  codex: { name: "Codex", plan: "edu" },
  agy: { name: "agy", plan: "ai pro, share of its 95% cap" },
};

/**
 * Reads the vendors. Rejects when the plugin is missing or down.
 */
export async function fetchVendors(signal?: AbortSignal): Promise<Vendors> {
  return (await fetchJson<Vendors>(VENDORS_URL, { init: { signal } })) ?? {};
}

/**
 * Converts the vendors into accounts: each window's share used and its reset time. A window with no reading (agy's
 * 5-hour bucket while its week is spent) is left out, and a vendor that cannot run now carries a "short" reason.
 */
export function vendorAccounts(v: Vendors | null): QuotaAccount[] {
  if (!v) return [];
  const out: QuotaAccount[] = [];
  for (const key of ["codex", "agy"] as const) {
    const vd = v[key];
    if (!vd) continue;
    out.push({
      name: NAMES[key].name,
      plan: NAMES[key].plan,
      windows: vd.windows
        .filter((w) => w.left !== null && w.reset !== null)
        .map((w) => ({
          label: w.name,
          pct: 100 - (w.left ?? 0),
          reset_at: new Date((w.reset ?? 0) * 1000).toISOString(),
        })),
      short: !vd.ok,
      next: v.go === key,
      error: vd.text,
    });
  }
  return out;
}
