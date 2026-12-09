/**
 * The Now header's quota line: per Claude account, the 5-hour and 7-day share used with a reset countdown, then
 * the per-model weekly shares. A stale reading (expired token, rate limit) shows dimmed with its reason and age, and
 * a stale window whose reset has passed shows as reset instead of its old share.
 */
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { shortAge } from "@/lib/now/now-feed";
import {
  countdown,
  pctTone,
  splitWindows,
  type QuotaAccount,
  type QuotaWindow,
} from "@/lib/now/quota";

const TONE = { danger: "text-destructive font-semibold", warning: "text-warning font-semibold" };

/**
 * Renders 1 window's share, e.g. "7d 34%", in the tone its share calls for.
 */
function Share({ w, reset }: { w: QuotaWindow; reset: boolean }) {
  const { t } = useTranslation("now");
  const tone = reset ? null : pctTone(w.pct);
  return (
    <span>
      <span className="text-muted-foreground">{w.label.replace(/^7d /, "")} </span>
      <span className={cn("tabular-nums text-foreground", tone && TONE[tone])}>
        {reset ? t("quotaReset") : `${Math.round(w.pct)}%`}
      </span>
    </span>
  );
}

/**
 * Renders 1 account: its name, main windows with countdowns and per-model shares.
 */
function Account({ a, now }: { a: QuotaAccount; now: number }) {
  const { t } = useTranslation("now");
  const { main, models } = splitWindows(a.windows);
  const passed = (w: QuotaWindow) => Boolean(a.stale) && new Date(w.reset_at).getTime() <= now;
  const note = a.stale && [
    t(`quotaReason.${a.reason ?? "error"}`),
    a.fetched_at && shortAge(a.fetched_at, now),
  ];
  return (
    <span
      title={a.error}
      className={cn("inline-flex items-baseline gap-2 whitespace-nowrap", a.stale && "opacity-55")}
    >
      <span className="font-semibold text-foreground">{a.name}</span>
      {main.map((w) => (
        <span key={w.label} className="inline-flex items-baseline gap-1">
          <Share w={w} reset={passed(w)} />
          {!passed(w) && (
            <span className="tabular-nums text-muted-foreground/80">
              {countdown(w.reset_at, now)}
            </span>
          )}
        </span>
      ))}
      {models.map((w) => (
        <Share key={w.label} w={w} reset={passed(w)} />
      ))}
      {note && <span className="text-muted-foreground">({note.filter(Boolean).join(", ")})</span>}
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
