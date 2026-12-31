/**
 * Shows a drafted message as a letter: normal type, its own line breaks, a comfortable width and a Copy button that
 * takes the exact text. The button is always visible, since copying is what a draft is for.
 */
import { useTranslation } from "react-i18next";
import { IconCheck, IconCopy } from "@tabler/icons-react";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";

export function LetterBlock({ text }: { text: string }) {
  const { t } = useTranslation();
  const { copied, copy } = useCopyToClipboard();
  const Icon = copied ? IconCheck : IconCopy;
  return (
    <div
      data-testid="letter-block"
      className="relative my-3 max-w-[72ch] rounded-lg border border-l-4 border-border border-l-primary bg-card px-4 py-3 pr-12 text-card-foreground"
    >
      <div className="whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere]">{text}</div>
      <button
        type="button"
        onClick={() => void copy(text)}
        aria-label={t("common:copy")}
        title={t("common:copy")}
        className="absolute top-1.5 right-1.5 grid size-8 cursor-pointer place-items-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground [@media(pointer:coarse)]:size-11"
      >
        <Icon className="size-4" />
      </button>
    </div>
  );
}
