"use client";

/**
 * Sidebar menu item that opens the acting task, or the whole selection, in
 * the Threads grid. A selection replaces the grid's earlier picks; a single
 * task joins them.
 */
import { IconLayoutGridAdd } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { useOpenInGrid } from "@/hooks/use-open-in-grid";
import { ContextMenuItem } from "./task-action-sheet-items";

/**
 * Renders "Open in grid" for 1 task or "Open N in grid" for a selection.
 */
export function TaskOpenInGridItem({ taskIds }: { taskIds: string[] }) {
  const { t } = useTranslation();
  const openInGrid = useOpenInGrid();
  const many = taskIds.length > 1;
  return (
    <ContextMenuItem
      data-testid="task-open-in-grid"
      onSelect={() => openInGrid(taskIds, { replace: many })}
    >
      <IconLayoutGridAdd className="mr-2 h-4 w-4" />
      {many ? t("task:openTasksInGrid", { count: taskIds.length }) : t("task:openInGrid")}
    </ContextMenuItem>
  );
}
