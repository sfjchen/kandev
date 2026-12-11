/**
 * The keyboard rule the Now screen's page and card shortcuts share: which keys they leave alone.
 */

/**
 * Reports whether a key belongs to something else: a held or modified key, a typing target, a dialog or menu, or
 * Enter and Space on a button or link, which keep their native action.
 */
export function ownedElsewhere(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null;
  if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return true;
  if (el?.closest("input, textarea, select, [contenteditable=true], [role=dialog], [role=menu]"))
    return true;
  return (e.key === "Enter" || e.key === " ") && Boolean(el?.closest("button, a"));
}
