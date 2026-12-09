/**
 * The Now header's quota line: per Claude account, the 5-hour and 7-day share used with a reset countdown, then
 * the per-model weekly shares. A stale reading (expired token, rate limit) shows dimmed with its age and reason.
 */
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { shortAge } from "@/lib/now/now-feed";
import { countdown, pctTone, splitWindows, type QuotaAccount, type QuotaWindow } from "@/lib/now/quota";

const TONE = { danger: "text-destructive font-semibold", warning: "text-warning font-semibold" };

/**
 * Renders 1 window's share, e.g. "7d 34%", in the tone its share calls for.
 */
function Share({ w }: { w: QuotaWindow }) {
  const tone = pctTone(w.pct);
  return (
    <span>
      <span className="text-muted-foreground">{w.label.replace(/^7d /, "")} </span>
      <span className={cn("tabular-nums text-foreground", tone && TONE[tone])}>{Math.round(w.pct)}%</span>
    </span>
  );
}

/**
 * Renders 1 account: its name, main windows with countdowns and per-model shares.
 */
function Account({ a, now }: { a: QuotaAccount; now: number }) {
  const { t } = useTranslation("now");
  const { main, models } = splitWindows(a.windows);
  const title = a.stale
    ? t("quotaStale", { age: a.fetched_at ? shortAge(a.fetched_at, now) : "?", error: a.error ?? "" })
    : undefined;
  return (
    <span title={title} className={cn("inline-flex items-baseline gap-2 whitespace-nowrap", a.stale && "opacity-55")}>
      <span className="font-semibold text-foreground">{a.name}</span>
      {main.length + models.length === 0 && <span className="text-muted-foreground">{t("quotaNone")}</span>}
      {main.map((w) => (
        <span key={w.label} className="inline-flex items-baseline gap-1">
          <Share w={w} />
          <span className="tabular-nums text-muted-foreground/80">{countdown(w.reset_at, now)}</span>
        </span>
      ))}
      {models.map((w) => (
        <Share key={w.label} w={w} />
      ))}
      {a.stale && a.windows.length > 0 && <span className="text-muted-foreground">({t("quotaAsOf", { age: shortAge(a.fetched_at ?? "", now) })})</span>}
    </span>
  );
}

/**
 * Renders every account on 1 wrapping line, or nothing when the plugin gave no reading.
 */
export function QuotaStrip({ accounts, now }: { accounts: QuotaAccount[] | null; now: number }) {
  if (!accounts?.length) return null;
  return (
    <div data-testid="now-quota" className="flex flex-wrap gap-x-5 gap-y-1 px-3 text-xs">
      {accounts.map((a) => (
        <Account key={a.name} a={a} now={now} />
      ))}
    </div>
  );
}
