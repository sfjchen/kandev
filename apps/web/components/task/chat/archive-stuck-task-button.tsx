"use client";

/**
 * Offers Archive on a recovery card whose own actions failed. Archiving settles a session that can no longer be
 * resumed (it also resolves an open delivery recovery block), so a stuck card always has a way out.
 */
import { useCallback, useState } from "react";
import { IconArchive } from "@tabler/icons-react";
import { controlSizingClassName } from "@kandev/ui/control-sizing";
import { Button } from "@kandev/ui/button";
import { useTranslation } from "react-i18next";
import { useArchiveAndSwitchTask } from "@/hooks/use-task-actions";

/**
 * Archives the task and moves on to the next one, showing a message when the archive itself fails.
 */
export function ArchiveStuckTaskButton({ taskId }: { taskId: string }) {
  const { t } = useTranslation();
  const archive = useArchiveAndSwitchTask();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const handleArchive = useCallback(async () => {
    setState("busy");
    try {
      await archive(taskId);
      setState("idle");
    } catch {
      setState("failed");
    }
  }, [archive, taskId]);

  return (
    <>
      <Button
        type="button"
        variant="default"
        disabled={state === "busy"}
        onClick={() => void handleArchive()}
        data-testid="recovery-archive-button"
        className={controlSizingClassName(
          "standard",
          "h-auto min-h-7 w-full cursor-pointer gap-1.5 whitespace-normal py-0.5 md:w-auto",
        )}
      >
        <IconArchive aria-hidden="true" className="size-3.5 shrink-0" />
        {t("task:archive")}
      </Button>
      {state === "failed" && (
        <p role="status" className="w-full text-xs text-muted-foreground">
          {t("task:failedToArchiveTask")}
        </p>
      )}
    </>
  );
}
