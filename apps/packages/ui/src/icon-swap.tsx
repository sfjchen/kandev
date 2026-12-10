import type { ReactNode } from "react";

import { cn } from "./lib/utils";

/**
 * Crossfades 2 icons in 1 fixed slot, so a state change (copy to copied, expand to restore) reads as the same control.
 * Both stay mounted, which keeps the swap interruptible. Only opacity and scale move; reduced motion swaps at once.
 */
function IconSwap({
  on,
  from,
  to,
  className,
}: {
  on: boolean;
  from: ReactNode;
  to: ReactNode;
  className?: string;
}) {
  const layer = "col-start-1 row-start-1 inline-grid size-full place-items-center";
  const motion = "transition-[opacity,scale] duration-150 ease-out motion-reduce:transition-none";
  const hidden = "scale-50 opacity-0";
  return (
    <span
      aria-hidden="true"
      data-slot="icon-swap"
      data-on={on}
      className={cn("inline-grid place-items-center", className)}
    >
      <span className={cn(layer, motion, on && hidden)}>{from}</span>
      <span className={cn(layer, motion, !on && hidden)}>{to}</span>
    </span>
  );
}

export { IconSwap };
