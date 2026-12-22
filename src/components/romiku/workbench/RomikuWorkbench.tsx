import { documentStatusLabels } from "../commercialLabels";
import { useState } from "react";
import { Link } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { safeRollbackEnabled } from "./rollbackPolicy";
import { WorkbenchMaintenance } from "./WorkbenchMaintenance";
import { workbenchTasks } from "./workbenchTasks";
import { CollectionControls } from "./CollectionControls";
import { ProductionDueControls, dueLabels } from "./ProductionDueControls";
import { useWorkbenchRefresh } from "./useWorkbenchRefresh";
import { sourceHref } from "../calendar/aggregation";
import { RecordDelete } from "../shared/RecordDelete";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CircleAlert,
  Factory,
  FileText,
  ListChecks,
  Package,
  Plus,
  RefreshCw,
  Send,
  Truck,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { formatMoney, shanghaiToday } from "../shared/displayFormat";
import {
  ReceivablesAging,
  SalesTrendPanel,
  WorkbenchKpis,
} from "./WorkbenchInsights";
const taskIcons: Record<string, LucideIcon> = {
  collection: Wallet,
  verification: CircleAlert,
  deferred: Wallet,
  production: Factory,
  production_anomaly: CircleAlert,
  packing: Package,
  outbound_follow_up: Send,
  order_delivery: Truck,
  quote: FileText,
  pi: FileText,
};
function TaskIcon({ kind }: { kind: string }) {
  const Icon = taskIcons[kind] ?? ListChecks;
  return (
    <span className="ds-task-icon" data-kind={kind}>
      <Icon size={18} aria-hidden />
    </span>
  );
}
const actions: Record<string, string> = {
  collection: "催款",
  verification: "核实",
  deferred: "确认",
  production: "确认交期",
  quote: "跟进",
  pi: "跟进",
  packing: "安排装箱",
  task: "处理",
  outbound_follow_up: "跟进",
  order_delivery: "确认交付",
  production_anomaly: "处理",
};
const actionLabel = (kind: string) => actions[kind] ?? "打开";
const tabs = {
  recent: "近期重点",
  collection: "待收款",
  arrange: "待安排",
  all: "全部待办",
};
const kinds: Record<string, string> = {
  collection: "收款",
  verification: "客户确认待核实",
  deferred: "客户未确认 / 草稿",
  production: "生产交期",
  quote: "报价单",
  pi: "PI",
  packing: "装箱发运",
  task: "手动任务",
  outbound_follow_up: "外贸跟进",
  order_delivery: "订单交付",
  production_anomaly: "生产异常",
};
const statuses: Record<string, string> = {
  ...documentStatusLabels,
  following_up: "跟进中",
  to_develop: "待开发",
  pending_quote: "待报价",
  overdue: "已逾期",
  todo: "待处理",
  done: "已完成",
  deposit: "待收定金",
  balance: "待收尾款",
  prepayment: "一次性应收",
  unknown: "待核实",
  unconfirmed: "客户未确认",
  draft: "草稿",
  needs_action: "待安排",
  scheduled: "已分类",
};
export function RomikuWorkbench() {
  return safeRollbackEnabled() ? (
    <WorkbenchMaintenance />
  ) : (
    <ControlledWorkbench />
  );
}
function useTasks(
  tab: keyof typeof tabs,
  search = "",
  kind = "",
  status = "",
  enabled = true,
) {
  return useQuery({
    queryKey: ["workbench-feed", tab, search, kind, status],
    queryFn: () => workbenchTasks(tab, search, kind, status),
    enabled,
    staleTime: 30_000,
  });
}
function ControlledWorkbench() {
  useWorkbenchRefresh();
  const [detailed, setDetailed] = useState(false);
  const [tab, setTab] = useState<keyof typeof tabs>("recent"),
    [search, setSearch] = useState(""),
    [kind, setKind] = useState(""),
    [status, setStatus] = useState(""),
    [page, setPage] = useState(0);
  const size = tab === "recent" ? 8 : 20;
  const cache = useQueryClient();
  const query = useTasks(tab, search, kind, status);
  const recent = useTasks("recent", "", "", "", !detailed && tab !== "recent");
  const arrange = useTasks(
    "arrange",
    "",
    "",
    "",
    !detailed && tab !== "arrange",
  );
  const data = query.data;
  const counts = {
    recent: recent.data?.total,
    arrange: arrange.data?.total,
    collection: data?.collectionCount,
  };
  const currentPage = Math.min(
    page,
    Math.max(0, Math.ceil((data?.total ?? 0) / size) - 1),
  );
  const today = shanghaiToday();
  function choose(t: keyof typeof tabs, k = "") {
    setDetailed(true);
    setTab(t);
    setKind(k);
    setStatus("");
    setSearch("");
    setPage(0);
  }
  return (
    <section className="ds-workbench space-y-4 min-w-0">
      <div className="ds-page-heading flex flex-wrap justify-between gap-3">
        <h1 className="text-3xl font-semibold">工作台</h1>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link to="/calendar">
              <CalendarDays aria-hidden />
              日历
            </Link>
          </Button>
          <Button asChild>
            <Link to="/calendar/tasks/new">
              <Plus aria-hidden />
              新建手动任务
            </Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              void cache.invalidateQueries({ queryKey: ["workbench-feed"] });
              void cache.invalidateQueries({
                queryKey: ["workbench-insights"],
              });
            }}
          >
            <RefreshCw aria-hidden />
            刷新
          </Button>
        </div>
      </div>
      <WorkbenchKpis />
      <div
        className={
          detailed
            ? "min-w-0"
            : "grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.78fr)_minmax(370px,1fr)]"
        }
      >
        <div className="ds-task-panel min-w-0 rounded-lg border bg-background p-4">
          <div className="ds-task-tabs flex flex-wrap items-center justify-between gap-2">
            {detailed ? (
              <h2 className="text-lg font-semibold">{tabs[tab]}</h2>
            ) : (
              <div
                role="group"
                aria-label="待办分组"
                className="flex flex-wrap gap-1"
              >
                <h2 className="sr-only">近期需要处理</h2>
                {(["recent", "collection", "arrange"] as const).map((key) => (
                  <button
                    type="button"
                    key={key}
                    aria-pressed={tab === key}
                    onClick={() => {
                      setTab(key);
                      setKind("");
                      setPage(0);
                    }}
                    className="rounded-xl px-3 py-2 text-sm text-muted-foreground"
                  >
                    {key === "recent" ? "今天和逾期" : tabs[key]}{" "}
                    <span className="rounded-full bg-muted px-1.5 text-xs text-foreground">
                      {counts[key] ?? "—"}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {detailed ? (
              <Button
                variant="ghost"
                onClick={() => {
                  choose("recent");
                  setDetailed(false);
                }}
              >
                返回业务概览
              </Button>
            ) : (
              <Button variant="ghost" onClick={() => choose("all")}>
                查看全部
                <ArrowUpRight aria-hidden />
              </Button>
            )}
          </div>
          {detailed && (
            <>
              <div
                className="mb-3 flex flex-wrap gap-2"
                aria-label="详细待办分类"
              >
                {Object.entries(tabs).map(([key, label]) => (
                  <Button
                    key={key}
                    variant={tab === key ? "default" : "outline"}
                    aria-pressed={tab === key}
                    onClick={() => choose(key as keyof typeof tabs)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
              <div className="ds-task-filters flex flex-wrap gap-3">
                <label>
                  搜索
                  <input
                    className="ml-2 max-w-full rounded border p-2"
                    aria-label="搜索待办"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(0);
                    }}
                    placeholder="单据名称、编号"
                  />
                </label>
                <label>
                  来源类型
                  <select
                    aria-label="来源类型"
                    className="ml-2 rounded border p-2"
                    value={kind}
                    onChange={(e) => {
                      setKind(e.target.value);
                      setPage(0);
                    }}
                  >
                    <option value="">全部</option>
                    {Object.entries(kinds).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  状态
                  <select
                    aria-label="筛选状态"
                    className="ml-2 w-32 rounded border p-2"
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value);
                      setPage(0);
                    }}
                  >
                    <option value="">全部状态</option>
                    {Object.entries(statuses).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </>
          )}
          {query.isPending && <p>正在加载待办…</p>}
          {query.error && <p role="alert">加载失败：{query.error.message}</p>}
          {data && (
            <>
              {detailed && (
                <p className="text-sm text-muted-foreground">
                  {data.total} 项待办
                </p>
              )}
              <div className="divide-y">
                {data.rows
                  .slice(currentPage * size, (currentPage + 1) * size)
                  .map((item) => (
                    <article
                      className="ds-task-row min-w-0 py-3 first:pt-0 last:pb-0"
                      key={item.id}
                    >
                      <div className="ds-task-body">
                        <TaskIcon kind={item.kind} />
                        <div className="min-w-0 break-words">
                          <Link
                            className="font-semibold underline"
                            to={sourceHref(item.source_table, item.source_id)}
                          >
                            {item.title}
                          </Link>
                          <p className="text-sm">
                            {kinds[item.kind] || "业务事项"} ·{" "}
                            {statuses[item.status] || "待处理"}
                          </p>
                          {item.amount != null && (
                            <p className="font-medium tabular-nums text-[#b8480f]">
                              {formatMoney(item.currency, item.amount)}
                            </p>
                          )}
                        </div>
                        <span
                          className="ds-deadline"
                          data-overdue={!!item.due && item.due < today}
                        >
                          <CalendarDays size={14} aria-hidden />
                          {item.due || "未安排日期"}
                        </span>
                        <div className="ds-task-actions flex items-center justify-end">
                          <Button asChild variant="outline" size="sm">
                            <Link
                              to={sourceHref(item.source_table, item.source_id)}
                            >
                              {actionLabel(item.kind)}{" "}
                              <ArrowRight aria-hidden />
                            </Link>
                          </Button>
                          {item.kind === "task" && (
                            <RecordDelete
                              kind="manual_task"
                              id={item.source_id}
                              label={item.title}
                            />
                          )}
                        </div>
                      </div>
                      {["collection", "verification", "deferred"].includes(
                        item.kind,
                      ) && <CollectionControls orderId={item.source_id} />}
                      {item.kind === "production" && (
                        <details>
                          <summary className="cursor-pointer py-2">
                            展开生产子单（{item.child_count} 单）
                          </summary>
                          <div className="space-y-3">
                            {item.children?.map((child) => (
                              <div
                                className="rounded border p-3"
                                key={child.id}
                              >
                                <Link
                                  to={sourceHref(
                                    "romiku_production_orders",
                                    child.id,
                                  )}
                                  className="underline"
                                >
                                  {child.document_number}
                                </Link>
                                <span className="ml-2">
                                  {dueLabels[child.classification]}
                                </span>
                                <ProductionDueControls
                                  productionId={child.id}
                                />
                              </div>
                            ))}
                          </div>
                        </details>
                      )}
                    </article>
                  ))}
              </div>
              {!data.rows.length && <p>当前没有符合条件的待办。</p>}
              {data.total > size && (
                <div className="ds-pagination flex gap-3 items-center pt-3 border-t">
                  <Button
                    variant="outline"
                    disabled={currentPage === 0}
                    onClick={() => setPage(currentPage - 1)}
                  >
                    上一页
                  </Button>
                  <span>第 {currentPage + 1} 页</span>
                  <Button
                    disabled={(currentPage + 1) * size >= data.total}
                    onClick={() => setPage(currentPage + 1)}
                  >
                    下一页
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
        {!detailed && (
          <aside aria-label="业务提醒" className="min-w-0 space-y-4">
            <ReceivablesAging />
            <SalesTrendPanel />
            {!!data?.unknown_total && (
              <section className="ds-verification rounded-lg p-4">
                <h2 className="font-semibold flex items-center gap-2">
                  <CircleAlert className="text-primary" size={19} aria-hidden />
                  客户确认待核实
                </h2>
                <p className="mt-2 text-sm">
                  {data.unknown_total} 张订单需要核实 · 潜在应收：
                  {data.potential_receivables
                    .map((x) => formatMoney(x.currency, x.amount))
                    .join("；") || "—"}
                </p>
                <Button
                  variant="link"
                  className="h-auto px-0 py-2"
                  onClick={() => choose("all", "verification")}
                >
                  查看待核实订单
                  <ArrowUpRight aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  className="flex h-auto max-w-full whitespace-normal px-0 text-xs"
                  onClick={() => choose("all", "deferred")}
                >
                  查看客户未确认 / 草稿有余额
                  <ArrowUpRight aria-hidden />
                </Button>
              </section>
            )}
          </aside>
        )}
      </div>
    </section>
  );
}
