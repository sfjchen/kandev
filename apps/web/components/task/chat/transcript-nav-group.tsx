"use client";

import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { IconListDetails, IconMessage } from "@tabler/icons-react";
import { ShareButton } from "@/components/task/share/share-button";
import { useToolSteps } from "@/components/theme/appearance";
import { JumpToLatestButton } from "./jump-to-latest-button";
import {
  ScrollToLastPromptButton,
  ScrollToStartButton,
  TranscriptScrollButton,
} from "./scroll-to-last-prompt-button";

export type TranscriptNavGroupProps = {
  canShare: boolean;
  taskId: string | null;
  sessionId: string | null;
  showJumpToLatest?: boolean;
  onJumpToLatest?: () => void;
  showScrollToLastPrompt?: boolean;
  onScrollToLastPrompt?: () => void;
  /** Where the last prompt sits relative to the viewport, i.e. which way
   * `onScrollToLastPrompt` will actually move the transcript. Defaults to
   * "up" for callers that don't track directionality. */
  lastPromptScrollDirection?: "up" | "down";
  showScrollToStart?: boolean;
  onScrollToStart?: () => void;
  usageControl?: ReactNode;
};

/**
 * Toggles the transcript between replies only and every agent step.
 */
function StepsToggle() {
  const { t } = useTranslation("appearance");
  const [steps, setSteps] = useToolSteps();
  const showing = steps === "all";
  return (
    <TranscriptScrollButton
      onClick={() => setSteps(showing ? "hide_all" : "all")}
      label={showing ? t("hideSteps") : t("showSteps")}
      testId="tool-steps-toggle"
      Icon={showing ? IconMessage : IconListDetails}
    />
  );
}

/** Transcript navigation, the agent steps toggle, optional Usage entry point, and Share in status-row order. */
export function TranscriptNavGroup({
  canShare,
  taskId,
  sessionId,
  showJumpToLatest,
  onJumpToLatest,
  showScrollToLastPrompt,
  onScrollToLastPrompt,
  lastPromptScrollDirection,
  showScrollToStart,
  onScrollToStart,
  usageControl,
}: TranscriptNavGroupProps) {
  const hasNavigationControls = Boolean(
    (showJumpToLatest && onJumpToLatest) ||
    (showScrollToStart && onScrollToStart) ||
    (showScrollToLastPrompt && onScrollToLastPrompt),
  );

  return (
    <>
      {hasNavigationControls && (
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 max-md:contents">
          {onJumpToLatest && (
            <JumpToLatestButton isVisible={Boolean(showJumpToLatest)} onClick={onJumpToLatest} />
          )}
          {showScrollToStart && onScrollToStart && (
            <ScrollToStartButton onClick={onScrollToStart} />
          )}
          {showScrollToLastPrompt && onScrollToLastPrompt && (
            <ScrollToLastPromptButton
              onClick={onScrollToLastPrompt}
              direction={lastPromptScrollDirection}
            />
          )}
        </div>
      )}
      <StepsToggle />
      {usageControl}
      {canShare && taskId && sessionId && (
        <ShareButton taskId={taskId} sessionId={sessionId} iconOnly />
      )}
    </>
  );
}
