/**
 * The Now screen's AI accounts panel: every Claude account (sp, se, pp) and the Codex and Antigravity workers, each
 * with its 5-hour and 7-day share used as a bar with a reset countdown, then the per-model weekly shares. A stale
 * reading (expired token, rate limit) shows dimmed with its reason and age, and a stale window whose reset has passed
 * shows as reset. The vendor the next Codex or Antigravity worker goes to is marked "next", and one that cannot take
 * a worker now is marked "out".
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
const BAR = { danger: "bg-destructive", warning: "bg-warning" };

/**
 * Renders 1 main window as a labelled bar with its share and the time to its reset.
 */
function WindowBar({ w, reset, now }: { w: QuotaWindow; reset: boolean; now: number }) {
  const { t } = useTranslation("now");
  const tone = reset ? null : pctTone(w.pct);
  const pct = reset ? 0 : Math.min(100, Math.max(0, w.pct));
  return (
    <div className="grid grid-cols-[1.75rem_minmax(0,1fr)_2.5rem_3.5rem] items-center gap-2 text-xs">
      <span className="text-muted-foreground">{w.label}</span>
      <span className="h-1.5 overflow-hidden rounded-full bg-muted">
        <span
          className={cn("block h-full rounded-full bg-foreground/40", tone && BAR[tone])}
          style={{ width: `${pct}%` }}
        />
      </span>
      <span className={cn("text-right tabular-nums", tone && TONE[tone])}>
        {reset ? t("quotaReset") : `${Math.round(w.pct)}%`}
      </span>
      <span className="text-right tabular-nums text-muted-foreground/80">
        {reset ? "" : countdown(w.reset_at, now)}
      </span>
    </div>
  );
}

/**
 * Renders the badge after an account's name: next worker, out of quota, or the stale reading's reason and age.
 */
function Badge({ a, now }: { a: QuotaAccount; now: number }) {
  const { t } = useTranslation("now");
  if (a.next)
    return <span className="text-[11px] font-semibold text-success">{t("quotaNext")}</span>;
  if (a.short)
    return <span className="text-[11px] font-semibold text-warning">{t("quotaOut")}</span>;
  if (!a.stale) return null;
  const note = [
    t(`quotaReason.${a.reason ?? "error"}`),
    a.fetched_at && shortAge(a.fetched_at, now),
  ];
  return (
    <span className="text-[11px] text-muted-foreground">({note.filter(Boolean).join(", ")})</span>
  );
}

/**
 * Renders 1 account: name, plan and badge, its main windows as bars, and the per-model weekly shares.
 */
function Account({ a, now }: { a: QuotaAccount; now: number }) {
  const { main, models } = splitWindows(a.windows);
  const passed = (w: QuotaWindow) => Boolean(a.stale) && new Date(w.reset_at).getTime() <= now;
  return (
    <li title={a.error} className={cn("space-y-1", a.stale && "opacity-55")}>
      <div className="flex items-baseline gap-2 text-xs">
        <span className="font-semibold text-foreground">{a.name}</span>
        {a.plan && <span className="text-[11px] text-muted-foreground">{a.plan}</span>}
        <Badge a={a} now={now} />
        {models.length > 0 && (
          <span className="ml-auto text-[11px] text-muted-foreground">
            {models.map((w) => `${w.label.replace(/^7d /, "")} ${Math.round(w.pct)}%`).join(" · ")}
          </span>
        )}
      </div>
      {main.map((w) => (
        <WindowBar key={w.label} w={w} reset={passed(w)} now={now} />
      ))}
    </li>
  );
}

/**
 * Renders the panel, or nothing when the plugin gave no reading.
 */
export function QuotaStrip({ accounts, now }: { accounts: QuotaAccount[]; now: number }) {
  const { t } = useTranslation("now");
  if (!accounts.length) return null;
  return (
    <section data-testid="now-quota" className="space-y-2">
      <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {t("bandAccounts")}
      </h2>
      <ul className="space-y-3 rounded-xl border bg-card p-3">
        {accounts.map((a) => (
          <Account key={a.name} a={a} now={now} />
        ))}
      </ul>
    </section>
  );
}
