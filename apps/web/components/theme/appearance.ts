/**
 * Color palette, text size and chat step visibility for this device. Both live in localStorage, apply as data attributes on <html>
 * (data-palette with data-mode, and data-text-size), and are read before first paint by the script in index.html,
 * so the page never flashes the default colors. The palettes' colors are in app/palettes.css.
 */
import { useSyncExternalStore } from "react";
import { STORAGE_KEYS } from "@/lib/settings/constants";

export type PaletteId = "claude" | "claude-code" | "paper" | "slate" | "t3" | "original";
export type TextSize = "compact" | "default" | "large";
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

const PALETTE_IDS = PALETTES.map((p) => p.id);

/**
 * Returns the stored palette and a setter that saves it and repaints at once.
 */
export function usePalette(): [PaletteId, (id: PaletteId) => void] {
  const id = useSyncExternalStore(
    subscribe,
    () => read(STORAGE_KEYS.PALETTE, PALETTE_IDS, DEFAULT_PALETTE),
    () => DEFAULT_PALETTE,
  );
  return [id, (next) => save(STORAGE_KEYS.PALETTE, next)];
}

/**
 * Returns the stored text size and a setter that saves it and repaints at once.
 */
export function useTextSize(): [TextSize, (id: TextSize) => void] {
  const id = useSyncExternalStore(
    subscribe,
    () => read(STORAGE_KEYS.TEXT_SIZE, TEXT_SIZES, "default"),
    () => "default" as TextSize,
  );
  return [id, (next) => save(STORAGE_KEYS.TEXT_SIZE, next)];
}

/**
 * Returns which agent steps the chat shows and a setter that saves it and re-renders every chat at once.
 */
export function useToolSteps(): [ToolSteps, (id: ToolSteps) => void] {
  const id = useSyncExternalStore(
    subscribe,
    () => read(STORAGE_KEYS.TOOL_STEPS, TOOL_STEPS, "hide_all"),
    () => "hide_all" as ToolSteps,
  );
  return [id, (next) => save(STORAGE_KEYS.TOOL_STEPS, next)];
}

/**
 * Puts the palette, light or dark mode and text size on <html>, and points the browser and iOS status bar color
 * at the palette's page background.
 */
export function applyAppearance(palette: PaletteId, mode: "light" | "dark", size: TextSize) {
  const root = document.documentElement;
  root.dataset.palette = palette;
  root.dataset.mode = mode;
  root.dataset.textSize = size;
  const bg = getComputedStyle(root).getPropertyValue("--background").trim();
  if (!bg) return;
  for (const meta of document.head.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = bg;
  }
}
