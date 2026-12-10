"use client";

/**
 * Offers Archive on a recovery card whose own actions failed. Archiving settles a session that can no longer be
 * resumed (it also resolves an open delivery recovery block), so a stuck card always has a way out.
 */
import { IconArchive } from "@tabler/icons-react";
import { controlSizingClassName } from "@kandev/ui/control-sizing";
import { Button } from "@kandev/ui/button";
import { useTranslation } from "react-i18next";
import { useTaskArchiveConfirm } from "@/hooks/use-task-archive-confirm";
import { TaskArchiveConfirmFlow } from "@/components/task/task-archive-confirm-flow";
import type { SessionRecoveryActions } from "@/hooks/domains/session/use-session-recovery-actions";

/**
 * Returns the Archive button for a recovery card's trailing slot once recovery failed or a guard blocks it for good,
 * else undefined, since any trailing content keeps the card's action row visible.
 */
export function stuckTaskArchive(
  owner: { taskId?: string | null } | null | undefined,
  actions: Pick<SessionRecoveryActions, "recoveryError" | "guardDetails">,
) {
  const stuck = actions.recoveryError || (actions.guardDetails && !actions.guardDetails.retryable);
  const taskId = owner?.taskId;
  return taskId && stuck ? <ArchiveStuckTaskButton taskId={taskId} /> : undefined;
}

/**
 * Archives the task through the shared, preference-aware confirmation, which warns about other running sessions
 * and toasts when the archive fails.
 */
export function ArchiveStuckTaskButton({ taskId }: { taskId: string }) {
  const { t } = useTranslation();
  const archive = useTaskArchiveConfirm(taskId);

  return (
    <>
      <Button
        type="button"
        variant="default"
        disabled={archive.isPending}
        onClick={archive.requestArchive}
        data-testid="recovery-archive-button"
        className={controlSizingClassName(
          "standard",
          "h-auto min-h-7 w-full cursor-pointer gap-1.5 whitespace-normal py-0.5 md:w-auto",
        )}
      >
        <IconArchive aria-hidden="true" className="size-3.5 shrink-0" />
        {t("task:archive")}
      </Button>
      <TaskArchiveConfirmFlow
        taskId={taskId}
        archive={archive}
        confirmTestId="recovery-archive-confirm"
      />
    </>
  );
}
