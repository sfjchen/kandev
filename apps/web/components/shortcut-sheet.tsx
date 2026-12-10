/**
 * Keyboard shortcut sheet: "?" outside a text field, or Cmd+/ anywhere but a code editor (as in the Claude desktop app), opens a
 * dialog listing every bound app shortcut with the keys this user has set, plus a link to the settings page that
 * changes them.
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@kandev/ui/dialog";
import { Kbd } from "@kandev/ui/kbd";
import Link from "@/components/routing/app-link";
import { useAppStore } from "@/components/state-provider";
import { SHORTCUTS } from "@/lib/keyboard/constants";
import { PERSONAL_SHORTCUTS as PERSONAL } from "@/hooks/use-personal-shortcuts";
import { coreShortcutEntries, resolveShortcutEntry } from "@/lib/keyboard/plugin-shortcuts";
import { isUnboundShortcut } from "@/lib/keyboard/shortcut-overrides";
import { useShortcutTargets } from "@/lib/keyboard/shortcut-targets";
import { formatShortcut, getKeydownElement, isEditableKeydownTarget } from "@/lib/keyboard/utils";
import { KEYBOARD_SHORTCUTS_SETTINGS_HREF } from "@/lib/settings-discovery/catalog/preferences";

/**
 * Listens for "?" and Cmd+/ and renders the sheet. Mounted once in the app shell.
 */
export function ShortcutSheet() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const targets = useShortcutTargets();
  const overrides = useAppStore((s) => s.userSettings.keyboardShortcuts);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const mod = e.metaKey || e.ctrlKey;
      const inCode = getKeydownElement(e)?.closest(".monaco-editor, .cm-editor");
      const slash = e.code === "Slash" || e.key === "/";
      const cmdSlash = mod && slash && !e.shiftKey && !e.altKey && !inCode;
      const plain = e.key === "?" && !mod && !e.altKey && !isEditableKeydownTarget(e);
      if (!cmdSlash && !plain) return;
      e.preventDefault();
      setOpen((v) => !v);
    };
    return targets.listen("keydown", onKey);
  }, [targets]);
  const rows: { id: string; label: string; keys: string }[] = [
    ...coreShortcutEntries(t)
      .map((e) => ({ id: e.id, label: e.label, sc: resolveShortcutEntry(e, overrides) }))
      .filter((r) => !isUnboundShortcut(r.sc))
      .map((r) => ({ id: r.id, label: r.label, keys: formatShortcut(r.sc) })),
    { id: "SUBMIT", label: t("appearance:shortcuts.send"), keys: formatShortcut(SHORTCUTS.SUBMIT) },
    { id: "NOW", label: t("appearance:shortcuts.now"), keys: formatShortcut(PERSONAL.now) },
    { id: "NEXT", label: t("appearance:shortcuts.next"), keys: formatShortcut(PERSONAL.next) },
    { id: "PREV", label: t("appearance:shortcuts.prev"), keys: formatShortcut(PERSONAL.prev) },
    {
      id: "SHEET",
      label: t("appearance:shortcuts.sheet"),
      keys: `? / ${formatShortcut(PERSONAL.sheet)}`,
    },
  ];
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md" data-testid="shortcut-sheet">
        <DialogHeader>
          <DialogTitle>{t("appearance:shortcuts.title")}</DialogTitle>
        </DialogHeader>
        <ul className="-mx-2 max-h-[60vh] overflow-y-auto">
          {rows.map((r) => (
            <li
              key={r.id}
              className="flex items-center justify-between gap-4 rounded-md px-2 py-1.5 text-sm hover:bg-muted"
            >
              <span className="min-w-0 truncate">{r.label}</span>
              <Kbd className="h-6 shrink-0 px-1.5 text-xs">{r.keys}</Kbd>
            </li>
          ))}
        </ul>
        <Link
          href={KEYBOARD_SHORTCUTS_SETTINGS_HREF}
          onClick={() => setOpen(false)}
          className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
        >
          {t("appearance:shortcuts.edit")}
        </Link>
      </DialogContent>
    </Dialog>
  );
}
