/**
 * The Now screen's row actions with their toasts and navigation: open a task or the board, mark done (1 or many),
 * start or archive a Backlog task, and reply inline.
 */
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/components/toast-provider";
import type { useNowFeed } from "@/hooks/domains/now/use-now-feed";
import { linkToTask, linkToTaskOverview } from "@/lib/links";
import type { NowItem } from "@/lib/now/now-feed";
import { useRouter } from "@/lib/routing/client-router";
import { useOpenInGrid } from "@/hooks/use-open-in-grid";

/**
 * Wraps the feed's actions with toasts and navigation for the page.
 */
export function useRowActions(feed: ReturnType<typeof useNowFeed>) {
  const { t } = useTranslation("now");
  const router = useRouter();
  const { toast } = useToast();
  const [replyFor, setReplyFor] = useState<string | null>(null);
  const openTask = useCallback((id: string) => router.push(linkToTask(id)), [router]);
  const open = useCallback((item: NowItem) => openTask(item.task.id), [openTask]);
  const board = useCallback(() => router.push(linkToTaskOverview({ board: true })), [router]);
  const grid = useOpenInGrid();
  const done = useCallback(
    (item: NowItem) => {
      feed.done(item.task).then(
        () => toast({ title: `Done: ${item.task.title}`, variant: "success" }),
        (err: unknown) =>
          toast({ title: "Could not mark done", description: String(err), variant: "error" }),
      );
    },
    [feed, toast],
  );
  const reply = useCallback(
    async (item: NowItem, text: string) => {
      try {
        await feed.reply(item.task, text);
        toast({ title: "Reply sent", variant: "success" });
      } catch (err) {
        toast({ title: "Could not send reply", description: String(err), variant: "error" });
        throw err;
      }
    },
    [feed, toast],
  );
  const toggleReply = useCallback(
    (item: NowItem) => setReplyFor((cur) => (cur === item.task.id ? null : item.task.id)),
    [],
  );
  const doneMany = useCallback(
    (items: NowItem[]) => {
      void Promise.allSettled(items.map((i) => feed.done(i.task))).then((rs) => {
        const failed = rs.filter((r) => r.status === "rejected").length;
        if (failed) toast({ title: t("doneManyFailed", { count: failed }), variant: "error" });
        else toast({ title: t("doneMany", { count: items.length }), variant: "success" });
      });
    },
    [feed, toast, t],
  );
  const start = useCallback(
    (item: NowItem) =>
      void feed.start(item.task).then(
        () => toast({ title: `${t("start")}: ${item.task.title}`, variant: "success" }),
        (err: unknown) =>
          toast({ title: t("startFailed"), description: String(err), variant: "error" }),
      ),
    [feed, toast, t],
  );
  const archive = useCallback(
    (item: NowItem) =>
      void feed
        .archive(item.task)
        .catch((err: unknown) =>
          toast({ title: t("archiveFailed"), description: String(err), variant: "error" }),
        ),
    [feed, toast, t],
  );
  return {
    open,
    openTask,
    board,
    grid,
    done,
    doneMany,
    start,
    archive,
    reply,
    replyFor,
    setReplyFor,
    toggleReply,
  };
}
