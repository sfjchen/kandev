/**
 * Palette gallery, font, corners, text size and agent steps controls for Settings > General > Appearance. Each palette card shows a small
 * mock of the Now screen in its light and dark colors, rendered with the real tokens, so what you pick is what the
 * app paints. Hovering a card previews it on the whole page; clicking keeps it.
 */
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { IconCheck, IconEye, IconLoader2, IconMessageQuestion } from "@tabler/icons-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@kandev/ui/select";
import { SettingsRow } from "@/components/settings/settings-group";
import { settingsControlClassName } from "@/components/settings/settings-control";
import {
  CORNERS,
  FONTS,
  PALETTES,
  TEXT_SIZES,
  TOOL_STEPS,
  useCorners,
  useFont,
  usePalette,
  useTextSize,
  useToolSteps,
  type PaletteId,
  type TextSize,
  type ToolSteps,
} from "@/components/theme/appearance";
import { cn } from "@/lib/utils";

/**
 * Renders a 1-screen mock in 1 palette and mode: a sidebar strip, a "Needs you" band of 3 status rows (the 1st
 * shown hovered), a chat exchange (your prompt bubble and the agent's reply) and a primary button.
 */
function PaletteSample({ id, mode }: { id: PaletteId; mode: "light" | "dark" }) {
  const { t } = useTranslation("appearance");
  const rows = [
    {
      icon: IconMessageQuestion,
      tone: "text-warning",
      bar: "bg-warning",
      title: t("sample.question"),
      meta: t("sample.questionMeta"),
    },
    {
      icon: IconEye,
      tone: "text-info",
      bar: "bg-info",
      title: t("sample.review"),
      meta: t("sample.reviewMeta"),
    },
    {
      icon: IconLoader2,
      tone: "text-running",
      bar: "bg-running",
      title: t("sample.running"),
      meta: t("sample.runningMeta"),
    },
  ];
  return (
    <div
      data-palette={id}
      data-mode={mode}
      aria-hidden
      className="flex h-52 overflow-hidden rounded-md border border-border bg-background text-foreground"
    >
      <div className="flex w-9 shrink-0 flex-col gap-1.5 border-r border-sidebar-border bg-sidebar p-2">
        <span className="h-1.5 w-8 rounded-full bg-sidebar-primary" />
        {[6, 5, 6, 4].map((w, i) => (
          <span
            key={i}
            className="h-1.5 rounded-full bg-muted-foreground/35"
            style={{ width: `${w * 3}px` }}
          />
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1 p-2">
        <span className="text-[9px] font-semibold tracking-wide text-warning uppercase">
          {t("sample.needsYou")}
        </span>
        {rows.map((r, i) => (
          <div
            key={r.title}
            className={cn(
              "relative flex items-start gap-1.5 rounded px-1.5 py-1",
              i === 0 && "bg-accent",
            )}
          >
            <span className={cn("absolute inset-y-1 left-0 w-0.5 rounded-full", r.bar)} />
            <r.icon className={cn("mt-px size-3 shrink-0", r.tone)} />
            <div className="min-w-0 leading-tight">
              <div className="truncate text-[10px] font-medium">{r.title}</div>
              <div className="truncate text-[9px] text-muted-foreground">{r.meta}</div>
            </div>
          </div>
        ))}
        <div className="mt-auto flex flex-col gap-1 border-t border-border pt-1.5">
          <span className="self-end rounded-md bg-muted px-1.5 py-0.5 text-[9px]">
            {t("sample.prompt")}
          </span>
          <span className="text-[9px] leading-tight">{t("sample.answer")}</span>
          <span className="self-end rounded bg-primary px-2 py-0.5 text-[9px] font-medium text-primary-foreground">
            {t("sample.reply")}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Renders the ranked palette cards. Hover or focus previews a palette on <html>; leaving restores the saved one.
 */
export function PalettePicker() {
  const { t } = useTranslation("appearance");
  const [palette, setPalette] = usePalette();
  const saved = useRef(palette);
  saved.current = palette;
  const preview = (id: PaletteId | null) => {
    document.documentElement.dataset.palette = id ?? saved.current;
  };
  useEffect(() => () => preview(null), []);
  return (
    <div className="space-y-2 py-3">
      <div>
        <div className="text-sm font-medium">{t("palette")}</div>
        <div className="text-xs text-muted-foreground">{t("paletteHint")}</div>
      </div>
      <div className="grid gap-3 lg:grid-cols-2" onMouseLeave={() => preview(null)}>
        {PALETTES.map(({ id, recommended }, i) => {
          const active = id === palette;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              onMouseEnter={() => preview(id)}
              onFocus={() => preview(id)}
              onBlur={() => preview(null)}
              onClick={() => setPalette(id)}
              className={cn(
                "group flex flex-col gap-2 rounded-lg border bg-card p-3 text-left transition-[border-color,box-shadow] duration-150",
                "hover:border-ring/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                active ? "border-ring ring-1 ring-ring/40" : "border-border",
              )}
            >
              <div className="flex items-center gap-2">
                <span className="text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                <span className="text-sm font-medium">{t(`names.${id}`)}</span>
                {recommended && (
                  <span className="rounded-full bg-primary/12 px-1.5 py-px text-[10px] font-medium text-primary">
                    {t("recommended")}
                  </span>
                )}
                {active && (
                  <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-foreground">
                    <IconCheck className="size-3.5" />
                    {t("inUse")}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <PaletteSample id={id} mode="light" />
                <PaletteSample id={id} mode="dark" />
              </div>
              <p className="text-xs leading-snug text-muted-foreground">{t(`blurbs.${id}`)}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Renders 1 style choice as buttons that each show their own look, so a pick is made by eye. A click applies it to the
 * whole app at once.
 */
function LookRow<T extends string>({
  label,
  hint,
  attr,
  ids,
  names,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  /** The data attribute that paints the look (see app/appearance.css). */
  attr: "data-font" | "data-corners";
  ids: readonly T[];
  names: (id: T) => string;
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="space-y-2 py-3">
      <div>
        <div className="text-sm font-medium">{label}</div>
        <div className="text-xs text-muted-foreground">{hint}</div>
      </div>
      <div role="group" aria-label={label} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {ids.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === value}
            onClick={() => onChange(id)}
            {...{ [attr]: id }}
            className={cn(
              "flex min-h-11 items-center justify-between gap-2 border bg-card px-3 py-2 text-left text-sm transition-colors duration-150 [border-radius:var(--radius)] [font-family:var(--font-sans)]",
              "hover:border-ring/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              id === value ? "border-ring ring-1 ring-ring/40" : "border-border",
            )}
          >
            {names(id)}
            {id === value && <IconCheck aria-hidden className="size-3.5 shrink-0" />}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Renders the font and corner choices.
 */
export function StyleRows() {
  const { t } = useTranslation("appearance");
  const [font, setFont] = useFont();
  const [corners, setCorners] = useCorners();
  return (
    <>
      <LookRow
        label={t("font")}
        hint={t("fontHint")}
        attr="data-font"
        ids={FONTS}
        names={(id) => t(`fonts.${id}`)}
        value={font}
        onChange={setFont}
      />
      <LookRow
        label={t("corners")}
        hint={t("cornersHint")}
        attr="data-corners"
        ids={CORNERS}
        names={(id) => t(`cornerNames.${id}`)}
        value={corners}
        onChange={setCorners}
      />
    </>
  );
}

/**
 * Renders the text size row: compact, default or large.
 */
export function TextSizeRow() {
  const { t } = useTranslation("appearance");
  const [size, setSize] = useTextSize();
  return (
    <SettingsRow
      label={t("textSize")}
      description={t("textSizeHint")}
      controlId="text-size"
      control={
        <Select value={size} onValueChange={(v) => setSize(v as TextSize)}>
          <SelectTrigger id="text-size" className={settingsControlClassName()}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TEXT_SIZES.map((s) => (
              <SelectItem key={s} value={s}>
                {t(`size.${s}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    />
  );
}

/**
 * Renders the agent steps setting: show all tool calls, hide the ones that succeeded, or hide them all. Hiding also
 * drops the agent's text between steps and keeps each turn's answer.
 */
export function ToolStepsRow() {
  const { t } = useTranslation("appearance");
  const [steps, setSteps] = useToolSteps();
  return (
    <SettingsRow
      label={t("toolSteps")}
      description={t("toolStepsHint")}
      controlId="tool-steps"
      control={
        <Select value={steps} onValueChange={(v) => setSteps(v as ToolSteps)}>
          <SelectTrigger id="tool-steps" className={settingsControlClassName()}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TOOL_STEPS.map((s) => (
              <SelectItem key={s} value={s}>
                {t(`steps.${s}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    />
  );
}
