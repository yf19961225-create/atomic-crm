import { lazy, Suspense } from "react";
const TradeSummary = lazy(() =>
  import("./intel/LinkedTrade").then((m) => ({ default: m.Summary })),
);
import { Link } from "react-router";
import { useDataProvider, type RaRecord } from "ra-core";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { InlineStatusSelect } from "../shared/InlineStatusSelect";
import { statusOptions } from "../shared/workflowStatus";
import { shanghaiDay, shanghaiToday, shortDay } from "../shared/displayFormat";
import { monthStart } from "../workbench/businessInsights";
import {
  followupDaysLeft,
  groupOutboundBoard,
  outboundBoardStats,
  outboundStages,
} from "./outboundBoard";

const LIMIT = 500;
const CARDS_PER_COLUMN = 40;
const choices = statusOptions("outbound");

function FollowupTag({ record, today }: { record: RaRecord; today: string }) {
  const left = followupDaysLeft(record, today);
  if (left === null) return null;
  const day = shortDay(shanghaiDay(record.next_follow_up_at) ?? "", today);
  if (left < 0)
    return (
      <span className="ds-tag" data-tone="danger">
        跟进逾期 {-left} 天
      </span>
    );
  if (left === 0)
    return (
      <span className="ds-tag" data-tone="warn">
        今天跟进
      </span>
    );
  return <span className="text-xs text-muted-foreground">{day} 再跟进</span>;
}

function Card({
  record,
  today,
  onMoved,
}: {
  record: RaRecord;
  today: string;
  onMoved: () => void;
}) {
  const last = shanghaiDay(record.last_contact_at);
  return (
    <article className="space-y-1.5 rounded-lg border bg-card p-3 text-sm">
      <Link
        className="block font-semibold text-foreground hover:text-primary"
        to={`/outbound-development?record=${encodeURIComponent(String(record.id))}`}
      >
        {String(record.brand_name || record.name)}
      </Link>
      <p className="text-xs text-muted-foreground">
        {[record.country, record.grade && `${record.grade} 级`]
          .filter(Boolean)
          .join(" · ") || "国家未填写"}
        {` · 跟进 ${Number(record.follow_up_count) || 0} 次`}
        {last && ` · 最近 ${shortDay(last, today)}`}
      </p>
      {(import.meta.env.VITE_DEPLOYMENT_ENV === "production" ||
        import.meta.env.VITE_DEPLOYMENT_ENV === "preview") &&
        record.business_intelligence?.preview_follow_v1 && (
          <Suspense fallback={null}>
            <TradeSummary record={record} />
          </Suspense>
        )}
      <div className="flex flex-wrap items-center gap-2">
        <InlineStatusSelect
          resource="romiku_outbound_companies"
          recordId={String(record.id)}
          recordLabel={String(record.name)}
          status={String(record.status)}
          choices={choices}
          label="阶段"
          onUpdated={onMoved}
        />
        <FollowupTag record={record} today={today} />
      </div>
    </article>
  );
}

/** Outbound companies as a board: one column per development stage. */
export function OutboundBoard() {
  const provider = useDataProvider();
  const today = shanghaiToday();
  const query = useQuery({
    queryKey: ["outbound-board"],
    retry: false,
    queryFn: () =>
      provider.getList("romiku_outbound_summary", {
        filter: { "archived_at@is": null },
        pagination: { page: 1, perPage: LIMIT },
        sort: { field: "updated_at", order: "DESC" },
      }),
  });
  const records = query.data?.data ?? [];
  const board = groupOutboundBoard(records, today);
  const stats = outboundBoardStats(records, today, monthStart(today));
  const refresh = () => void query.refetch();
  return (
    <div className="space-y-4">
      <div
        aria-label="开发概况"
        className="flex flex-wrap gap-x-7 gap-y-1 rounded-xl border bg-card px-4 py-3 text-sm"
      >
        <span>
          本月新增 <b>{stats.addedThisMonth}</b>
        </span>
        <span>
          回复率 <b>{stats.replyRate === null ? "—" : `${stats.replyRate}%`}</b>
        </span>
        <span className={stats.dueToday ? "text-[#c62828]" : undefined}>
          今天该跟进 <b>{stats.dueToday}</b>
        </span>
      </div>
      {query.isPending && <p role="status">正在加载外贸开发…</p>}
      {query.error && (
        <p role="alert">
          无法加载外贸开发。
          <Button variant="outline" onClick={refresh}>
            重试
          </Button>
        </p>
      )}
      {(query.data?.total ?? 0) > LIMIT && (
        <p className="text-sm text-muted-foreground">
          只显示最近更新的 {LIMIT} 家公司。
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        {outboundStages.map((stage) => {
          const cards = board[stage.key];
          return (
            <section
              key={stage.key}
              aria-label={stage.label}
              className="min-w-0 space-y-2 rounded-xl bg-muted/60 p-2.5"
            >
              <header className="flex items-center justify-between px-1">
                <span data-status-tone={stage.tone}>{stage.label}</span>
                <span className="text-xs text-muted-foreground">
                  {cards.length}
                </span>
              </header>
              {cards.slice(0, CARDS_PER_COLUMN).map((record) => (
                <Card
                  key={record.id}
                  record={record}
                  today={today}
                  onMoved={refresh}
                />
              ))}
              {cards.length > CARDS_PER_COLUMN && (
                <p className="px-1 text-xs text-muted-foreground">
                  还有 {cards.length - CARDS_PER_COLUMN} 家，在列表里查看。
                </p>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
