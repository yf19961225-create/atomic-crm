import type { ReactNode } from "react";
import { useDataProvider } from "ra-core";
import { useQuery } from "@tanstack/react-query";
import { formatMoney, shanghaiToday } from "../shared/displayFormat";
import {
  daysAgo,
  inTransitAmounts,
  monthStart,
  receivablesAging,
  sourceConversion,
  type CurrencyAmounts,
} from "./businessInsights";

const shanghaiStart = (day: string) => `${day}T00:00:00+08:00`;

/**
 * Read-only business figures for the workbench: inquiry volume and
 * conversion, money in transit and receivables (per currency, never summed
 * across currencies), receivables aging and where orders come from.
 */
function useBusinessInsights() {
  const provider = useDataProvider();
  const today = shanghaiToday();
  return useQuery({
    queryKey: ["workbench-insights", today],
    retry: false,
    staleTime: 60_000,
    queryFn: async () => {
      const count = async (resource: string, filter: Record<string, unknown>) =>
        (
          await provider.getList(resource, {
            filter,
            pagination: { page: 1, perPage: 1 },
            sort: { field: "id", order: "ASC" },
          })
        ).total ?? 0;
      const since90 = shanghaiStart(daysAgo(today, 90));
      const [thisMonth, lastMonth, leads90, won90, outbound90, orders] =
        await Promise.all([
          count("romiku_website_inquiries", {
            "submitted_at@gte": shanghaiStart(monthStart(today)),
          }),
          count("romiku_website_inquiries", {
            "submitted_at@gte": shanghaiStart(monthStart(today, -1)),
            "submitted_at@lt": shanghaiStart(monthStart(today)),
          }),
          count("romiku_website_inquiries", { "submitted_at@gte": since90 }),
          count("romiku_website_inquiries", {
            "submitted_at@gte": since90,
            status: "won",
          }),
          count("romiku_outbound_companies", { "created_at@gte": since90 }),
          provider
            .getList("romiku_order_totals", {
              filter: { "archived_at@is": null },
              pagination: { page: 1, perPage: 1000 },
              sort: { field: "created_at", order: "DESC" },
            })
            .then((r) => r.data),
        ]);
      const recentOrders = orders.filter(
        (o) => String(o.created_at ?? "") >= daysAgo(today, 90),
      );
      return {
        thisMonth,
        lastMonth,
        leads90,
        won90,
        inTransit: inTransitAmounts(orders),
        inTransitCount: orders.filter((o) =>
          ["confirmed", "in_production", "ready_to_ship"].includes(
            String(o.status),
          ),
        ).length,
        aging: receivablesAging(orders, today),
        sources: sourceConversion(recentOrders, leads90, outbound90),
      };
    },
  });
}

const money = (sums: CurrencyAmounts) => {
  const entries = Object.entries(sums).filter(([, v]) => v > 0);
  return entries.length
    ? entries.map(([currency, amount]) => formatMoney(currency, amount))
    : ["0.00"];
};

function Kpi({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone?: "warn";
}) {
  return (
    <div className="min-w-0 rounded-xl border bg-card px-4 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div
        className={`mt-1 text-2xl font-semibold leading-tight tabular-nums ${tone === "warn" ? "text-[#b8480f]" : ""}`}
      >
        {value}
      </div>
      {note && <div className="mt-0.5 text-xs">{note}</div>}
    </div>
  );
}

export function WorkbenchKpis() {
  const { data, error } = useBusinessInsights();
  if (error)
    return (
      <p role="alert" className="text-sm text-muted-foreground">
        经营数据暂时无法读取。
      </p>
    );
  const diff = data ? data.thisMonth - data.lastMonth : 0;
  const overdue: CurrencyAmounts = {};
  const owed: CurrencyAmounts = {};
  for (const [currency, b] of Object.entries(data?.aging ?? {})) {
    owed[currency] = b.current + b.within30 + b.over30;
    overdue[currency] = b.within30 + b.over30;
  }
  const stacked = (lines: string[]) =>
    lines.map((line) => (
      <span key={line} className="block text-lg">
        {line}
      </span>
    ));
  return (
    <div
      aria-label="经营指标"
      className="grid grid-cols-2 gap-3 lg:grid-cols-4"
    >
      <Kpi
        label="本月新询盘"
        value={data?.thisMonth ?? "—"}
        note={
          data && (
            <span className={diff >= 0 ? "text-[#1d7a35]" : "text-destructive"}>
              比上月 {diff >= 0 ? "+" : ""}
              {diff}
            </span>
          )
        }
      />
      <Kpi
        label="询盘→成交（近 90 天）"
        value={
          data
            ? data.leads90
              ? `${Math.round((data.won90 / data.leads90) * 100)}%`
              : "—"
            : "—"
        }
        note={
          data && (
            <span className="text-muted-foreground">
              {data.won90} 单成交 / {data.leads90} 条询盘
            </span>
          )
        }
      />
      <Kpi
        label="在途订单金额"
        value={data ? stacked(money(data.inTransit)) : "—"}
        note={
          data && (
            <span className="text-muted-foreground">
              {data.inTransitCount} 单已确认、生产中或待发货
            </span>
          )
        }
      />
      <Kpi
        label="待收款"
        tone="warn"
        value={data ? stacked(money(owed)) : "—"}
        note={
          data &&
          Object.values(overdue).some((v) => v > 0) && (
            <span className="text-destructive">
              其中逾期 {money(overdue).join("；")}
            </span>
          )
        }
      />
    </div>
  );
}

const agingColors = {
  current: "#2e9d58",
  within30: "#e0a100",
  over30: "#d64545",
};

export function ReceivablesAging() {
  const { data } = useBusinessInsights();
  const rows = Object.entries(data?.aging ?? {});
  return (
    <section className="rounded-lg border bg-background p-4">
      <h2 className="font-semibold">应收账龄</h2>
      <p className="mb-2 text-xs text-muted-foreground">
        按币种分开统计，不同币种不相加；按尾款到期日计算逾期。
      </p>
      {!rows.length && (
        <p className="text-sm text-muted-foreground">暂无应收。</p>
      )}
      {rows.map(([currency, bucket]) => {
        const total = bucket.current + bucket.within30 + bucket.over30;
        return (
          <div
            key={currency}
            className="my-2 grid grid-cols-[48px_minmax(0,1fr)_auto] items-center gap-2 text-sm"
          >
            <b>{currency}</b>
            <div className="flex h-2.5 overflow-hidden rounded bg-muted">
              {(Object.keys(agingColors) as (keyof typeof agingColors)[]).map(
                (key) => (
                  <i
                    key={key}
                    title={formatMoney(currency, bucket[key])}
                    style={{
                      width: `${(bucket[key] / total) * 100}%`,
                      background: agingColors[key],
                    }}
                  />
                ),
              )}
            </div>
            <span className="text-right tabular-nums">
              {formatMoney("", total)}
            </span>
          </div>
        );
      })}
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        {[
          ["current", "未到期 / 未定日期"],
          ["within30", "逾期 30 天内"],
          ["over30", "逾期超过 30 天"],
        ].map(([key, label]) => (
          <span key={key} className="inline-flex items-center gap-1">
            <i
              className="inline-block h-2 w-2 rounded-sm"
              style={{
                background: agingColors[key as keyof typeof agingColors],
              }}
            />
            {label}
          </span>
        ))}
      </div>
    </section>
  );
}

export function SourceConversionPanel() {
  const { data } = useBusinessInsights();
  const rows = data?.sources ?? [];
  const max = Math.max(1, ...rows.map((r) => r.leads ?? r.deals));
  return (
    <section className="rounded-lg border bg-background p-4">
      <h2 className="font-semibold">询盘来源 → 成交</h2>
      <p className="mb-2 text-xs text-muted-foreground">
        近 90 天：各渠道新增多少线索、成了多少订单。
      </p>
      {rows.map((row) => (
        <div
          key={row.label}
          className="my-1.5 grid grid-cols-[104px_minmax(0,1fr)_64px] items-center gap-2 text-sm"
        >
          <span>{row.label}</span>
          <div
            className="h-4 rounded bg-primary/80"
            style={{ width: `${((row.leads ?? row.deals) / max) * 100}%` }}
          />
          <span className="text-right tabular-nums">
            {row.leads === null
              ? `${row.deals} 单`
              : `${row.deals}/${row.leads}`}
          </span>
        </div>
      ))}
    </section>
  );
}
