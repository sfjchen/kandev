import {
  IconArrowMerge,
  IconChevronDown,
  IconChevronUp,
  IconEdit,
  IconGitFork,
  IconSend,
  IconTrash,
} from "@tabler/icons-react";
import {
  useCallback,
  useLayoutEffect,
  useRef,
  type FocusEvent,
  type ReactNode,
  type Ref,
} from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@kandev/ui";
import { cn } from "@/lib/utils";
import type { QueuedMessage } from "@/lib/state/slices/session/types";
import { useQueuedToNewTask } from "./use-queued-to-new-task";

export type QueuedGhostRowActionsProps = {
  canExpand: boolean;
  disclosureButtonRef: Ref<HTMLButtonElement>;
  expanded: boolean;
  canMerge: boolean;
  canEdit: boolean;
  canRemove: boolean;
  onToggleExpand: () => void;
  onMerge?: () => void | Promise<void>;
  onStartEdit: () => void;
  onRemove: () => void;
  onSendNow?: () => void;
  /** Queued row; user-authored rows get a "Start as new task" action. */
  entry: QueuedMessage;
  sendNowDisabled: boolean;
};

function assignRef(ref: Ref<HTMLButtonElement>, element: HTMLButtonElement | null): void {
  if (typeof ref === "function") ref(element);
  else if (ref) ref.current = element;
}

function useDisclosureFocusRecovery(
  canExpand: boolean,
  disclosureButtonRef: Ref<HTMLButtonElement>,
) {
  const disclosureElementRef = useRef<HTMLButtonElement | null>(null);
  const removeElementRef = useRef<HTMLButtonElement | null>(null);
  const disclosureWasFocusedRef = useRef(false);
  const focusRemoveAfterDisclosureRemovalRef = useRef(false);
  const disclosureRef = useCallback(
    (element: HTMLButtonElement | null) => {
      const previousElement = disclosureElementRef.current;
      if (
        element === null &&
        previousElement &&
        (document.activeElement === previousElement || disclosureWasFocusedRef.current)
      ) {
        focusRemoveAfterDisclosureRemovalRef.current = true;
      }
      disclosureElementRef.current = element;
      assignRef(disclosureButtonRef, element);
    },
    [disclosureButtonRef],
  );
  const onDisclosureFocus = useCallback(() => {
    disclosureWasFocusedRef.current = true;
  }, []);
  const onDisclosureBlur = useCallback((event: FocusEvent<HTMLButtonElement>) => {
    if (event.currentTarget.isConnected) disclosureWasFocusedRef.current = false;
  }, []);

  useLayoutEffect(() => {
    if (canExpand || !focusRemoveAfterDisclosureRemovalRef.current) return;
    removeElementRef.current?.focus();
    focusRemoveAfterDisclosureRemovalRef.current = false;
  }, [canExpand]);

  return {
    disclosureRef,
    removeRef: removeElementRef,
    onDisclosureFocus,
    onDisclosureBlur,
  };
}

const ICON_BUTTON_CLASS =
  "h-6 w-6 cursor-pointer p-0 text-muted-foreground hover:text-foreground [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11";

/**
 * Renders one ghost icon action of a queued row, touch-sized on coarse pointers.
 */
function RowIconButton({
  title,
  testId,
  onClick,
  disabled,
  children,
}: {
  title: string;
  testId: string;
  onClick?: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      className={ICON_BUTTON_CLASS}
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      data-testid={testId}
    >
      {children}
    </Button>
  );
}

export function QueuedGhostRowActions({
  canExpand,
  disclosureButtonRef,
  expanded,
  canMerge,
  canEdit,
  canRemove,
  onToggleExpand,
  onMerge,
  onStartEdit,
  onRemove,
  onSendNow,
  entry,
  sendNowDisabled,
}: QueuedGhostRowActionsProps) {
  const { t } = useTranslation();
  // onRemove tolerates an entry that is already gone, so it doubles as the queue resync.
  const onNewTask = useQueuedToNewTask(entry, onRemove);
  const { disclosureRef, removeRef, onDisclosureFocus, onDisclosureBlur } =
    useDisclosureFocusRecovery(canExpand, disclosureButtonRef);

  return (
    <div
      data-testid="queue-entry-actions"
      className={cn(
        "flex items-center gap-0.5 flex-shrink-0 transition-opacity",
        // Hover-reveal on devices that support hover (desktop); always
        // visible on touch surfaces where there's no hover affordance.
        "opacity-0 group-hover:opacity-100 focus-within:opacity-100",
        "[@media(hover:none)]:opacity-100",
        "[@media(pointer:coarse)]:opacity-100",
      )}
    >
      <RowIconButton
        title={t("chat:sendNowQueuedMessage")}
        testId="queue-entry-send-now"
        onClick={onSendNow}
        disabled={sendNowDisabled}
      >
        <IconSend className="h-3.5 w-3.5" />
      </RowIconButton>
      {onNewTask && (
        <RowIconButton
          title={t("chat:moveQueuedToNewTask")}
          testId="queue-entry-new-task"
          onClick={onNewTask}
        >
          <IconGitFork className="h-3.5 w-3.5" />
        </RowIconButton>
      )}
      {canMerge && onMerge && (
        <RowIconButton
          title={t("chat:mergeWithAbove")}
          testId="queue-entry-merge"
          onClick={onMerge}
        >
          <IconArrowMerge className="h-3.5 w-3.5" />
        </RowIconButton>
      )}
      {canEdit && (
        <RowIconButton
          title={t("chat:editQueuedMessage")}
          testId="queue-entry-edit"
          onClick={onStartEdit}
        >
          <IconEdit className="h-3.5 w-3.5" />
        </RowIconButton>
      )}
      {canExpand && (
        <Button
          ref={disclosureRef}
          variant="ghost"
          size="sm"
          className={ICON_BUTTON_CLASS}
          onClick={onToggleExpand}
          title={expanded ? t("chat:collapseMessage") : t("chat:expandMessage")}
          data-testid="queue-entry-expand"
          aria-expanded={expanded}
          onFocus={onDisclosureFocus}
          onBlur={onDisclosureBlur}
        >
          {expanded ? (
            <IconChevronUp className="h-3.5 w-3.5" />
          ) : (
            <IconChevronDown className="h-3.5 w-3.5" />
          )}
        </Button>
      )}
      {canRemove && (
        <Button
          ref={removeRef}
          variant={null}
          size="sm"
          className="h-6 w-6 cursor-pointer p-0 text-muted-foreground hover:bg-muted dark:hover:bg-muted/50 [@media(pointer:fine)]:hover:text-destructive [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11"
          onClick={onRemove}
          title={t("chat:removeQueuedMessage")}
          data-testid="queue-entry-remove"
        >
          <IconTrash className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}
