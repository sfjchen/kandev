"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { IconChevronDown } from "@tabler/icons-react";
import { Button } from "@kandev/ui/button";
import { useTranslation } from "react-i18next";
import { useResponsiveBreakpoint } from "@/hooks/use-responsive-breakpoint";
import { cn } from "@/lib/utils";
import { ClarificationMarkdown } from "./clarification-markdown";

/**
 * Background shared by a question bundle. Phones show its first 2 lines, fading out under a mask, with a toggle for
 * the rest, so the question and its choices stay above the fold. Wider screens show all of it.
 */
export function ClarificationContext({ children }: { children: string }) {
  const { t } = useTranslation();
  const { isMobile } = useResponsiveBreakpoint();
  const [open, setOpen] = useState(false);
  const [clipped, setClipped] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const clamp = isMobile && !open;
  // Rendering the Markdown again would replace its links and drop a focus or click in progress.
  const text = useMemo(
    () => <ClarificationMarkdown variant="context">{children}</ClarificationMarkdown>,
    [children],
  );

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !clamp) return;
    const measure = () => {
      // A collapsed panel has no height; keep the last reading instead of dropping the toggle.
      if (el.clientHeight > 0) setClipped(el.scrollHeight > el.clientHeight + 1);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [children, clamp]);

  return (
    <div
      data-testid="clarification-context"
      className="mx-4 mt-3 mb-2 flex items-start gap-1 text-[13px] max-md:mt-1 max-md:text-muted-foreground"
    >
      <div
        ref={ref}
        // A link inside the hidden part can take keyboard focus, which shows the whole text.
        onFocus={(e) => e.target.matches(":focus-visible") && setOpen(true)}
        className={cn(
          "min-w-0 flex-1",
          clamp && "max-h-[2lh] overflow-hidden leading-relaxed [&>*>*]:my-0 [&_p+p]:mt-0",
          clamp && clipped && "[mask-image:linear-gradient(to_bottom,black_50%,transparent)]",
        )}
      >
        {text}
      </div>
      {isMobile && clipped && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="-mr-2 shrink-0"
          aria-expanded={open}
          aria-label={open ? t("github:showLess") : t("github:showMore")}
          data-testid="clarification-context-toggle"
          onClick={() => setOpen((cur) => !cur)}
        >
          <IconChevronDown
            className={cn(
              "transition-transform duration-150 motion-reduce:transition-none",
              open && "rotate-180",
            )}
          />
        </Button>
      )}
    </div>
  );
}
