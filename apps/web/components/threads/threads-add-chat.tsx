"use client";

/**
 * The deck's chat picker: a searchable list of the workspace's agent chats
 * with a check on each one already on screen. Picking an unchecked chat adds
 * it to the Grid view (seeding the Grid with the chats on screen when another
 * view is active); unchecking removes it from a hand-picked view.
 */
import { useState } from "react";
import { IconCheck, IconLayoutGridAdd } from "@tabler/icons-react";
import { Button } from "@kandev/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@kandev/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@kandev/ui/popover";
import { useTranslation } from "react-i18next";
import { useAppStore } from "@/components/state-provider";
import { useMobileListingOptions } from "@/components/kanban/mobile-listing-options-context";
import { useOpenInGrid } from "@/hooks/use-open-in-grid";
import { GRID_THREAD_VIEW_ID } from "@/lib/state/slices/ui/thread-view-builtins";
import type { ActiveThread } from "@/lib/threads/active-threads";
import type { ThreadCandidate } from "@/lib/threads/thread-view-query";
import { cn } from "@/lib/utils";

/**
 * Returns the toggle for 1 picker row, or null when the row cannot change.
 */
function useToggleChat(threads: readonly ActiveThread[]) {
  const openInGrid = useOpenInGrid();
  const remove = useAppStore((state) => state.removeThreadFromView);
  const active = useAppStore((state) =>
    state.threadViews.views.find((view) => view.id === state.threadViews.activeViewId),
  );
  const shown = threads.map((thread) => thread.taskId);
  const picked = active?.taskScope.mode === "selected";
  return (taskId: string) => {
    if (shown.includes(taskId)) {
      if (picked) remove(taskId);
      return;
    }
    const isGrid = active?.id === GRID_THREAD_VIEW_ID;
    openInGrid(isGrid ? [taskId] : [...shown, taskId], { replace: !isGrid, navigate: false });
  };
}

/**
 * Renders the Add chat button and its searchable picker.
 */
export function ThreadsAddChat({
  candidates,
  threads,
}: {
  candidates: readonly ThreadCandidate[];
  threads: readonly ActiveThread[];
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const inlineOptions = useMobileListingOptions();
  const toggle = useToggleChat(threads);
  if (inlineOptions) return null;
  const shown = new Set(threads.map((thread) => thread.taskId));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 shrink-0 cursor-pointer gap-1 px-3 text-xs"
          aria-label={t("threads:addChat")}
          title={t("threads:addChatHint")}
          data-testid="threads-add-chat"
        >
          <IconLayoutGridAdd className="h-4 w-4" />
          <span className="hidden lg:inline">{t("threads:addChat")}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <Command>
          <CommandInput placeholder={t("threads:addChatSearch")} />
          <CommandList className="max-h-80">
            <CommandEmpty>{t("threads:addChatEmpty")}</CommandEmpty>
            <CommandGroup>
              {candidates.map((candidate) => {
                const isShown = shown.has(candidate.taskId);
                return (
                  <CommandItem
                    key={candidate.taskId}
                    value={`${candidate.title} ${candidate.taskId}`}
                    onSelect={() => toggle(candidate.taskId)}
                    className="min-h-11 cursor-pointer gap-2"
                    data-testid={`threads-add-chat-${candidate.taskId}`}
                  >
                    <IconCheck
                      className={cn("h-4 w-4 shrink-0", isShown ? "opacity-100" : "opacity-0")}
                    />
                    <span className="min-w-0 flex-1 truncate">{candidate.title}</span>
                    <span className="shrink-0 truncate text-[11px] text-muted-foreground">
                      {candidate.workflowName}
                    </span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
