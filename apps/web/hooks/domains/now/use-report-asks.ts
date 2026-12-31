/**
 * Supplies decision cards for the asks in finished agents' reports, and answers them with a normal chat message, which
 * any agent vendor takes and which wakes a stopped agent. Answered and skipped reports are kept in localStorage by
 * message id, so a card stays gone across reloads and tabs, and a new report brings a new card.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/components/toast-provider";
import { getLocalStorage, setLocalStorage } from "@/lib/local-storage";
import { asksReply, reportDecision, type Report } from "@/lib/now/asks";
import type { Decision } from "@/lib/now/decide";
import { fetchLastReport } from "@/lib/now/now-api";
import type { NowItem, NowTask } from "@/lib/now/now-feed";
import { byKey, repeatKey } from "@/lib/now/repeats";
import type { ClarificationAnswer } from "@/lib/types/http";

const SETTLED_KEY = "kandev.now.asks";
/** How many settled report ids are kept; older ones belong to tasks long gone from review. */
const SETTLED_MAX = 300;
/** Asks older than this stay in the review list only, so an old backlog never floods the Decide band. */
const MAX_AGE_MS = 14 * 86_400_000;

/**
 * Reports whether a review item is recent enough for its report's asks to make a card.
 */
export function isFresh(item: NowItem): boolean {
  return Date.now() - Date.parse(item.since) < MAX_AGE_MS;
}

/**
 * Keeps the ids of reports whose asks are settled, following other tabs. Returns the ids and an add action.
 */
function useSettled(): [Set<string>, (id: string) => void] {
  const [ids, setIds] = useState<string[]>(() => getLocalStorage<string[]>(SETTLED_KEY, []));
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === SETTLED_KEY) setIds(getLocalStorage<string[]>(SETTLED_KEY, []));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const add = useCallback((id: string) => {
    const next = [...getLocalStorage<string[]>(SETTLED_KEY, []), id].slice(-SETTLED_MAX);
    setLocalStorage(SETTLED_KEY, next);
    setIds(next);
  }, []);
  return [useMemo(() => new Set(ids), [ids]), add];
}

type Ask = { d: Decision; key: string };

/**
 * Keeps 1 card per repeated task, its newest open ask, and counts the older ones waiting behind it. Once that card is
 * settled the next older one takes its place, so every ask is seen before it goes.
 */
function newestPerTask(asks: Ask[]): Decision[] {
  return byKey(asks, (a) => a.key).map((runs) => {
    const [newest] = runs.sort((a, b) => Date.parse(b.d.createdAt) - Date.parse(a.d.createdAt));
    return { ...newest.d, earlier: runs.length - 1 };
  });
}

/**
 * Returns the report cards for the review items, 1 per repeated task (its newest run), oldest first, with send and skip actions. Send first checks that the
 * report is still the chat's last word, so a card answered on another device or in the chat never sends twice; it
 * then says so and drops the card.
 */
export function useReportAsks(
  items: NowItem[],
  reports: Map<string, Report>,
  reply: (task: NowTask, text: string) => Promise<void>,
) {
  const { t } = useTranslation("now");
  const { toast } = useToast();
  const [settled, settle] = useSettled();
  const decisions = useMemo(() => {
    const open = items.flatMap((i) => {
      const r = reports.get(i.task.id);
      // A queued prompt is an answer on its way, perhaps from another device.
      if (!r || settled.has(r.id) || i.task.status_summary?.queued_prompt_count) return [];
      const d = reportDecision(i, r);
      return d ? [{ d, key: repeatKey(i) }] : [];
    });
    return newestPerTask(open).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  }, [items, reports, settled]);
  const send = useCallback(
    async (d: Decision, answers: ClarificationAnswer[]) => {
      const task = items.find((i) => i.task.id === d.taskId)?.task;
      if (!task) throw new Error("The task left the review list");
      const cur = await fetchLastReport(d.sessionId);
      const moved = cur?.id !== d.reportId || cur?.answered;
      if (moved) toast({ title: t("askMovedOn", { title: d.title }), variant: "error" });
      else await reply(task, asksReply(d, answers));
      settle(d.reportId!);
    },
    [items, reply, settle, toast, t],
  );
  const skip = useCallback(async (d: Decision) => settle(d.reportId!), [settle]);
  return { decisions, send, skip };
}
