/**
 * Color palette, font, corners, text size and chat step visibility for this device. They live in localStorage, apply as
 * data attributes on <html> (data-palette with data-mode, data-font, data-corners and data-text-size), and are read before first paint by the script in index.html,
 * so the page never flashes the default colors. The palettes' colors are in app/palettes.css,
 * the fonts and corners in app/appearance.css.
 */
import { useSyncExternalStore } from "react";
import { STORAGE_KEYS } from "@/lib/settings/constants";

export type PaletteId = "claude" | "claude-code" | "paper" | "slate" | "t3" | "original";
export type TextSize = "compact" | "default" | "large";
export type Font = "figtree" | "system" | "geist" | "serif";
export type Corners = "sharp" | "default" | "round";
/** Which agent steps (tool calls, thinking, subagents, text between them) the chat shows. Replies only by default. */
export type ToolSteps = "all" | "hide_successful" | "hide_all";

/** Palettes in ranked order; names and blurbs are in the "appearance" locale namespace. */
export const PALETTES: { id: PaletteId; recommended?: boolean }[] = [
  { id: "claude", recommended: true },
  { id: "claude-code" },
  { id: "paper" },
  { id: "slate" },
  { id: "t3" },
  { id: "original" },
];

export const TEXT_SIZES: TextSize[] = ["compact", "default", "large"];
export const FONTS: Font[] = ["figtree", "system", "geist", "serif"];
export const CORNERS: Corners[] = ["sharp", "default", "round"];
export const TOOL_STEPS: ToolSteps[] = ["all", "hide_successful", "hide_all"];

export const DEFAULT_PALETTE: PaletteId = "claude";
const CHANGE = "kandev:appearance";

/**
 * Reads a stored value and falls back when it is missing or not 1 of the allowed ids.
 */
function read<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  if (typeof window === "undefined") return fallback;
  const v = window.localStorage.getItem(key) as T | null;
  return v && allowed.includes(v) ? v : fallback;
}

/**
 * Subscribes to appearance changes from this tab and from other tabs.
 */
function subscribe(cb: () => void) {
  window.addEventListener(CHANGE, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(CHANGE, cb);
    window.removeEventListener("storage", cb);
  };
}

/**
 * Saves 1 appearance value and tells every hook in this tab.
 */
function save(key: string, value: string) {
  window.localStorage.setItem(key, value);
  window.dispatchEvent(new Event(CHANGE));
}

/**
 * Returns 1 stored choice and a setter that saves it and repaints at once.
 */
function useChoice<T extends string>(
  key: string,
  allowed: readonly T[],
  fallback: T,
): [T, (id: T) => void] {
  const id = useSyncExternalStore(
    subscribe,
    () => read(key, allowed, fallback),
    () => fallback,
  );
  return [id, (next) => save(key, next)];
}

const PALETTE_IDS = PALETTES.map((p) => p.id);

export const usePalette = () => useChoice(STORAGE_KEYS.PALETTE, PALETTE_IDS, DEFAULT_PALETTE);
export const useTextSize = () => useChoice(STORAGE_KEYS.TEXT_SIZE, TEXT_SIZES, "default");
export const useFont = () => useChoice(STORAGE_KEYS.FONT, FONTS, "figtree");
export const useCorners = () => useChoice(STORAGE_KEYS.CORNERS, CORNERS, "default");
/** Which agent steps the chat shows. */
export const useToolSteps = () => useChoice(STORAGE_KEYS.TOOL_STEPS, TOOL_STEPS, "hide_all");

/**
 * Puts the palette, light or dark mode, text size, font and corners on <html>, and points the browser and iOS status bar color
 * at the palette's page background.
 */
export function applyAppearance(look: {
  palette: PaletteId;
  mode: "light" | "dark";
  textSize: TextSize;
  font: Font;
  corners: Corners;
}) {
  const root = document.documentElement;
  Object.assign(root.dataset, look);
  const bg = getComputedStyle(root).getPropertyValue("--background").trim();
  if (!bg) return;
  for (const meta of document.head.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = bg;
  }
}
