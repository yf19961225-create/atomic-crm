import type { RaRecord } from "ra-core";
import { daysBetween, shanghaiDay } from "../shared/displayFormat";

/** Board columns; each groups a few outbound statuses. */
export const outboundStages = [
  { key: "new", label: "未联系", tone: "neutral", statuses: ["to_develop"] },
  {
    key: "contacted",
    label: "已联系",
    tone: "blue",
    statuses: ["contacted", "no_reply"],
  },
  {
    key: "talking",
    label: "有回复",
    tone: "amber",
    statuses: ["replied", "communicating", "purchase_intent"],
  },
  {
    key: "quoting",
    label: "报价 / 打样",
    tone: "orange",
    statuses: ["to_quote", "quoted", "sampling"],
  },
  { key: "parked", label: "暂停", tone: "closed", statuses: ["paused"] },
] as const;

export type OutboundStageKey = (typeof outboundStages)[number]["key"];

const stageOf = (status: unknown) =>
  outboundStages.find((stage) =>
    (stage.statuses as readonly string[]).includes(String(status)),
  )?.key;

/** Days until the next follow-up; negative when overdue, null when unset. */
export function followupDaysLeft(record: RaRecord, today: string) {
  const day = shanghaiDay(record.next_follow_up_at);
  return day ? daysBetween(today, day) : null;
}

/**
 * Companies per column, those needing a follow-up soonest first. Invalid and
 * archived companies are left off the board.
 */
export function groupOutboundBoard(records: RaRecord[], today: string) {
  const columns = Object.fromEntries(
    outboundStages.map((stage) => [stage.key, [] as RaRecord[]]),
  ) as Record<OutboundStageKey, RaRecord[]>;
  for (const record of records) {
    if (record.archived_at) continue;
    const stage = stageOf(record.status);
    if (stage) columns[stage].push(record);
  }
  const key = (record: RaRecord) =>
    followupDaysLeft(record, today) ?? Number.MAX_SAFE_INTEGER;
  for (const stage of outboundStages)
    columns[stage.key].sort((a, b) => key(a) - key(b));
  return columns;
}

const reachedOut = new Set<string>(
  outboundStages.slice(1).flatMap((stage) => [...stage.statuses]),
);
const answered = new Set<string>(
  outboundStages.slice(2, 4).flatMap((stage) => [...stage.statuses]),
);

/** Headline numbers above the board. */
export function outboundBoardStats(
  records: RaRecord[],
  today: string,
  monthStart: string,
) {
  const live = records.filter((r) => !r.archived_at);
  const contacted = live.filter((r) => reachedOut.has(String(r.status)));
  const replies = live.filter((r) => answered.has(String(r.status)));
  return {
    addedThisMonth: live.filter(
      (r) => (shanghaiDay(r.created_at) ?? "") >= monthStart,
    ).length,
    dueToday: live.filter((r) => {
      const left = followupDaysLeft(r, today);
      return left !== null && left <= 0 && r.status !== "invalid";
    }).length,
    replyRate: contacted.length
      ? Math.round((replies.length / contacted.length) * 100)
      : null,
  };
}
