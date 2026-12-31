"use client";

import { AppThemeProvider, useTheme } from "@/components/theme/app-theme";
import {
  applyAppearance,
  useCorners,
  useFont,
  usePalette,
  useTextSize,
} from "@/components/theme/appearance";
import { ReactNode, useEffect, useLayoutEffect } from "react";

// fallbacks when the palette's --background is not readable yet
const TITLEBAR_THEME_COLORS = {
  light: "#ffffff",
  dark: "#181818",
} as const;
const OVERLAY_THEME_COLOR_SELECTOR = 'meta[data-kandev-window-controls-theme-color="true"]';

function DesktopPwaThemeColor() {
  const { resolvedTheme, effectiveTheme } = useTheme();

  useEffect(() => {
    if (typeof navigator === "undefined") return;
    const overlay = navigator.windowControlsOverlay;
    if (!overlay) return;

    const syncThemeColor = () => {
      const activeThemeColor = document.head.querySelector<HTMLMetaElement>(
        OVERLAY_THEME_COLOR_SELECTOR,
      );
      if (!overlay.visible) {
        activeThemeColor?.remove();
        return;
      }

      const themeColor = activeThemeColor ?? document.createElement("meta");
      themeColor.name = "theme-color";
      themeColor.content =
        effectiveTheme?.definition?.ui?.background ||
        getComputedStyle(document.documentElement).getPropertyValue("--background").trim() ||
        TITLEBAR_THEME_COLORS[resolvedTheme];
      themeColor.dataset.kandevWindowControlsThemeColor = "true";
      if (!activeThemeColor) document.head.prepend(themeColor);
    };

    syncThemeColor();
    overlay.addEventListener("geometrychange", syncThemeColor);
    return () => {
      overlay.removeEventListener("geometrychange", syncThemeColor);
      document.head.querySelector(OVERLAY_THEME_COLOR_SELECTOR)?.remove();
    };
  }, [resolvedTheme, effectiveTheme]);

  return null;
}

function MonacoThemeBridge() {
  const { effectiveTheme } = useTheme();
  useEffect(() => {
    let current = true;
    void import("@/components/editors/monaco/monaco-init").then(({ setMonacoColorTheme }) => {
      if (current) setMonacoColorTheme(effectiveTheme);
    });
    return () => {
      current = false;
    };
  }, [effectiveTheme]);
  return null;
}

/**
 * Keeps the palette, light or dark mode, text size, font and corners on <html> in step with the saved choices.
 */
function AppearanceSync() {
  const { resolvedTheme } = useTheme();
  const [palette] = usePalette();
  const [textSize] = useTextSize();
  const [font] = useFont();
  const [corners] = useCorners();
  useLayoutEffect(
    () => applyAppearance({ palette, mode: resolvedTheme, textSize, font, corners }),
    [palette, resolvedTheme, textSize, font, corners],
  );
  return null;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <AppThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem={true}
      // Suppress per-element color transitions during a theme flip so every
      // surface (buttons, panels, backgrounds) switches in the same instant
      // instead of each animating at its own `transition-colors` duration.
      disableTransitionOnChange
    >
      <AppearanceSync />
      <DesktopPwaThemeColor />
      <MonacoThemeBridge />
      {children}
    </AppThemeProvider>
  );
}
