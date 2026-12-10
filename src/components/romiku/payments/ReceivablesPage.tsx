import { Link } from "react-router";
import { creditDays } from "../orders/creditTerms";
import { useDataProvider } from "ra-core";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { formatMoney, shanghaiToday, shortDay } from "../shared/displayFormat";
import { useListParams } from "../shared/useListParams";
import { monthStart } from "../workbench/businessInsights";
import {
  DUE_SOON_DAYS,
  filterReceivables,
  receivableRows,
  reminderMailto,
  sumByCurrency,
  type ReceivableFilter,
  type ReceivableRow,
} from "./receivables";

const PAGE_SIZE = 500;

function useReceivables(today: string) {
  const provider = useDataProvider();
  return useQuery({
    queryKey: ["receivables-page", today],
    retry: false,
    queryFn: async () => {
      const [orders, payments] = await Promise.all([
        provider.getList("romiku_order_totals", {
          filter: { "remaining_amount@gt": 0, "archived_at@is": null },
          pagination: { page: 1, perPage: PAGE_SIZE },
          sort: { field: "document_date", order: "ASC" },
        }),
        provider.getList("romiku_payments", {
          filter: {
            status: "active",
            "received_at@gte": `${monthStart(today)}T00:00:00+08:00`,
          },
          pagination: { page: 1, perPage: PAGE_SIZE },
          sort: { field: "received_at", order: "DESC" },
        }),
      ]);
      const orderIds = [...new Set(payments.data.map((p) => p.order_id))];
      const paidOrders = orderIds.length
        ? (await provider.getMany("romiku_orders", { ids: orderIds })).data
        : [];
      const currencyOf = new Map(
        paidOrders.map((o) => [String(o.id), String(o.currency || "")]),
      );
      return {
        rows: receivableRows(orders.data, today),
        receivedThisMonth: sumByCurrency(
          payments.data.map((p) => ({
            currency: currencyOf.get(String(p.order_id)) ?? "",
            amount: Number(p.amount) || 0,
          })),
        ),
        receivedCount: payments.data.length,
        truncated: (orders.total ?? 0) > orders.data.length,
      };
    },
  });
}

const moneyList = (sums: Array<{ currency: string; amount: number }>) =>
  sums.length
    ? sums.map((s) => formatMoney(s.currency, s.amount)).join(" / ")
    : "—";
const outstanding = (rows: ReceivableRow[]) =>
  sumByCurrency(
    rows.map((r) => ({ currency: r.currency, amount: r.outstanding })),
  );

function Tile({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note: string;
  tone?: string;
}) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-xl font-semibold tabular-nums ${tone ?? ""}`}>
        {value}
      </div>
      <div className="text-xs text-muted-foreground">{note}</div>
    </div>
  );
}

function DueCell({ row, today }: { row: ReceivableRow; today: string }) {
  if (!row.dueDay) {
    const days = row.part === "balance" ? creditDays(row.order) : null;
    return (
      <span className="text-muted-foreground">
        {days ? `送货后 ${days} 天` : "未设到期日"}
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 tabular-nums">
      {shortDay(row.dueDay, today)}
      {row.daysLeft !== null && row.daysLeft < 0 ? (
        <span className="ds-tag" data-tone="danger">
          逾期 {-row.daysLeft} 天
        </span>
      ) : (
        <span className="text-xs text-muted-foreground">
          {row.daysLeft === 0 ? "今天到期" : `还有 ${row.daysLeft} 天`}
        </span>
      )}
    </span>
  );
}

const filters: Array<[ReceivableFilter, string]> = [
  ["", "全部待收"],
  ["overdue", "已逾期"],
  ["soon", `${DUE_SOON_DAYS} 天内到期`],
];

/** Every open deposit and balance across orders, soonest due first. */
export function ReceivablesPage() {
  const today = shanghaiToday();
  const list = useListParams({ field: "due", order: "ASC" });
  const filter = (
    ["overdue", "soon"].includes(list.status) ? list.status : ""
  ) as ReceivableFilter;
  const query = useReceivables(today);
  const all = query.data?.rows ?? [];
  const overdue = filterReceivables(all, "overdue");
  const soon = filterReceivables(all, "soon");
  const rows = filterReceivables(all, filter);
  const count = (f: ReceivableFilter) =>
    f === "overdue" ? overdue.length : f === "soon" ? soon.length : all.length;
  return (
    <section className="ds-page space-y-4">
      <div className="ds-page-heading flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-semibold">收款</h1>
      </div>
      <div
        aria-label="收款概况"
        className="grid grid-cols-2 gap-3 md:grid-cols-4"
      >
        <Tile
          label="待收合计"
          value={moneyList(outstanding(all))}
          note={`${all.length} 单`}
        />
        <Tile
          label="已逾期"
          value={moneyList(outstanding(overdue))}
          note={`${overdue.length} 单`}
          tone={overdue.length ? "text-[#c62828]" : undefined}
        />
        <Tile
          label={`${DUE_SOON_DAYS} 天内到期`}
          value={moneyList(outstanding(soon))}
          note={`${soon.length} 单`}
        />
        <Tile
          label="本月已收"
          value={moneyList(query.data?.receivedThisMonth ?? [])}
          note={`${query.data?.receivedCount ?? 0} 笔`}
          tone="text-[#1d7a35]"
        />
      </div>
      <div
        role="tablist"
        aria-label="收款筛选"
        className="flex flex-wrap items-center gap-2"
      >
        {filters.map(([key, label]) => (
          <Button
            key={key || "all"}
            role="tab"
            aria-selected={filter === key}
            variant={filter === key ? "default" : "outline"}
            onClick={() => list.setStatus(key)}
          >
            {label} {count(key)}
          </Button>
        ))}
      </div>
      {query.isPending && <p role="status">正在加载待收款…</p>}
      {query.error && (
        <p role="alert">
          无法加载待收款。
          <Button variant="outline" onClick={() => void query.refetch()}>
            重试
          </Button>
        </p>
      )}
      {query.data?.truncated && (
        <p className="text-sm text-muted-foreground">
          只显示最早的 {PAGE_SIZE} 单。
        </p>
      )}
      <div className="ds-table-scroll overflow-auto rounded-xl border bg-card">
        <table className="ds-mobile-cards w-full text-left text-sm">
          <thead>
            <tr className="text-muted-foreground">
              <th className="p-3 font-medium">客户</th>
              <th className="p-3 font-medium">订单</th>
              <th className="p-3 font-medium">款项</th>
              <th className="p-3 text-right font-medium">待收</th>
              <th className="p-3 text-right font-medium">已收</th>
              <th className="p-3 font-medium">到期</th>
              <th className="p-3 font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const amount = formatMoney(row.currency, row.outstanding);
              return (
                <tr key={row.id} className="border-t">
                  <td className="p-3" data-primary>
                    {row.customer}
                  </td>
                  <td className="p-3" data-label="订单">
                    <Link
                      className="font-semibold text-primary"
                      to={`/orders/${row.id}`}
                    >
                      {String(row.order.document_number || "未编号订单")}
                    </Link>
                  </td>
                  <td className="p-3" data-label="款项">
                    {row.part === "deposit" ? "定金" : "尾款"}
                  </td>
                  <td
                    className="p-3 text-right font-semibold tabular-nums text-[#b8480f]"
                    data-label="待收"
                  >
                    {amount}
                  </td>
                  <td className="p-3 text-right tabular-nums" data-label="已收">
                    {formatMoney(row.currency, row.received)}
                  </td>
                  <td className="p-3" data-label="到期">
                    <DueCell row={row} today={today} />
                  </td>
                  <td className="p-3">
                    <span className="flex flex-wrap gap-2">
                      <Button asChild size="sm" variant="outline">
                        <Link to={`/orders/${row.id}?tab=payments`}>
                          登记收款
                        </Link>
                      </Button>
                      {row.email && (
                        <Button asChild size="sm" variant="outline">
                          <a href={reminderMailto(row, amount)}>写催款邮件</a>
                        </Button>
                      )}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {query.data && rows.length === 0 && (
          <p className="p-6 text-muted-foreground">没有待收款。</p>
        )}
      </div>
    </section>
  );
}
