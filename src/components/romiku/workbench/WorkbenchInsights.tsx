import {
  ShoppingBag,
  Package,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useId, useMemo, useState, type ReactNode } from "react";
import { readRelated } from "../outbound/workflow";
import { useDataProvider } from "ra-core";
import { useQuery } from "@tanstack/react-query";
import { formatMoney, shanghaiToday } from "../shared/displayFormat";
import {
  monthlySales,
  monthComparison,
  inTransitStatuses,
  inTransitAmounts,
  monthStart,
  receivablesAging,
  type CurrencyAmounts,
} from "./businessInsights";

const shanghaiStart = (day: string) => `${day}T00:00:00+08:00`;

function useOrderInsights() {
  const provider = useDataProvider();
  const today = shanghaiToday();
  return useQuery({
    queryKey: ["workbench-insights", "orders", today],
    retry: false,
    staleTime: 60_000,
    queryFn: async () => {
      const orders = await readRelated(
        provider,
        "romiku_order_totals",
        {
          "archived_at@is": null,
        },
        {
          perPage: 500,
          columns: [
            "id",
            "archived_at",
            "currency",
            "total",
            "remaining_amount",
            "status",
            "terms_snapshot",
            "actual_delivery_at",
            "balance_due_at",
            "due_at",
            "deposit_due_at",
            "document_date",
            "created_at",
          ],
        },
      );
      return {
        orders,
        inTransit: inTransitAmounts(orders),
        inTransitCount: orders.filter((o) =>
          inTransitStatuses.includes(String(o.status)),
        ).length,
        aging: receivablesAging(orders, today),
      };
    },
  });
}

// Customer count and order history can fail independently of receivables.
function useNewCustomers() {
  const provider = useDataProvider();
  const today = shanghaiToday();
  return useQuery({
    queryKey: ["workbench-insights", "new-customers", today],
    retry: false,
    staleTime: 60_000,
    queryFn: async () =>
      (
        await provider.getList("romiku_formal_customers", {
          meta: { columns: ["id"] },
          filter: {
            "archived_at@is": null,
            "created_at@gte": shanghaiStart(monthStart(today)),
            "created_at@lt": shanghaiStart(monthStart(today, 1)),
          },
          pagination: { page: 1, perPage: 1 },
          sort: { field: "id", order: "ASC" },
        })
      ).total ?? null,
  });
}
function useSales() {
  const provider = useDataProvider();
  const today = shanghaiToday();
  const orders = useOrderInsights();
  const history = useQuery({
    queryKey: ["workbench-insights", "sales-history", today],
    retry: false,
    staleTime: 60_000,
    queryFn: () =>
      readRelated(
        provider,
        "romiku_status_history",
        {
          resource_type: "order",
        },
        {
          perPage: 500,
          columns: [
            "id",
            "resource_type",
            "resource_id",
            "to_status",
            "change_source",
            "changed_at",
          ],
        },
      ),
  });
  const orderRows = orders.data?.orders;
  const events = history.data;
  const sales = useMemo(
    () =>
      orderRows && events ? monthlySales(orderRows, events, today) : undefined,
    [orderRows, events, today],
  );
  return { sales, error: history.error || orders.error, orders };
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
  icon: Icon,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  icon: LucideIcon;
}) {
  return (
    <div className="ds-metric">
      <div className="flex items-center gap-2">
        <span>
          <Icon size={16} aria-hidden />
        </span>
        {label}
      </div>
      <div className="ds-metric-value tabular-nums">{value}</div>
      <div className="ds-metric-note">{note}</div>
    </div>
  );
}

export function WorkbenchKpis() {
  const {
    sales,
    error: salesError,
    orders: { data, error },
  } = useSales();
  const customers = useNewCustomers();
  if (error)
    return (
      <p role="alert" className="text-sm text-muted-foreground">
        经营数据暂时无法读取。
      </p>
    );
  const active = sales?.series.filter((s) => s.values[5] || s.values[4]) ?? [];
  const overdue: CurrencyAmounts = {};
  const owed: CurrencyAmounts = {};
  for (const [currency, b] of Object.entries(data?.aging ?? {})) {
    owed[currency] = b.current + b.within30 + b.over30;
    overdue[currency] = b.within30 + b.over30;
  }
  const stacked = (lines: string[]) =>
    lines.map((line) => (
      <span key={line} className="ds-amount">
        {line.includes(" ") ? (
          <>
            <small>{line.split(" ")[0]}</small>{" "}
            {line.slice(line.indexOf(" ") + 1)}
          </>
        ) : (
          line
        )}
      </span>
    ));
  return (
    <div aria-label="经营指标" className="ds-metrics">
      <Kpi
        icon={TrendingUp}
        label="本月销售额"
        value={
          sales
            ? stacked(
                active.length
                  ? active.map(({ currency, values }) =>
                      formatMoney(currency, values[5]),
                    )
                  : ["0.00"],
              )
            : "—"
        }
        note={
          salesError
            ? "销售数据暂不可用"
            : sales &&
              (active.length
                ? active.map(({ currency, values }) => (
                    <span
                      key={currency}
                      className={
                        values[5] === values[4]
                          ? "block"
                          : values[5] > values[4]
                            ? "block ds-positive"
                            : "block ds-warning"
                      }
                    >
                      {active.length > 1 ? currency + " " : ""}
                      {monthComparison(values[5], values[4])}
                    </span>
                  ))
                : "与上月持平")
        }
      />
      <Kpi
        icon={ShoppingBag}
        label="本月新增订单"
        value={
          sales ? (
            <span className="ds-amount">
              {sales.newOrders} <small>单</small>
            </span>
          ) : (
            "—"
          )
        }
        note={
          customers.error ? (
            "客户数据暂不可用"
          ) : (
            <>新增正式客户 {customers.data ?? "—"} 家</>
          )
        }
      />
      <Kpi
        icon={Package}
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
        icon={Wallet}
        label="待收款"
        value={data ? stacked(money(owed)) : "—"}
        note={
          data &&
          Object.values(overdue).some((v) => v > 0) && (
            <span className="ds-warning">
              其中逾期 {money(overdue).join("；")}
            </span>
          )
        }
      />
    </div>
  );
}

const agingSegments = [
  ["current", "未到期 / 未定日期", "#725cf5"],
  ["within30", "逾期 30 天内", "#ffb45e"],
  ["over30", "逾期超过 30 天", "#fa6977"],
] as const;

export function ReceivablesAging() {
  const { data } = useOrderInsights();
  const rows = Object.entries(data?.aging ?? {});
  return (
    <section className="ds-aging border">
      <h2>应收账龄</h2>
      {!rows.length && (
        <p className="text-sm text-muted-foreground">
          {data ? "暂无应收。" : "—"}
        </p>
      )}
      {rows.map(([currency, bucket]) => {
        const total = bucket.current + bucket.within30 + bucket.over30;
        const current = (bucket.current / total) * 100;
        const through30 = ((bucket.current + bucket.within30) / total) * 100;
        return (
          <div key={currency} className="ds-aging-group tabular-nums">
            <strong>{formatMoney(currency, total)}</strong>
            <div className="ds-aging-body">
              <div
                className="ds-ring"
                style={{
                  background: `conic-gradient(${agingSegments[0][2]} ${current}%, ${agingSegments[1][2]} ${current}% ${through30}%, ${agingSegments[2][2]} ${through30}%)`,
                }}
              >
                <div>
                  <b>{current.toFixed(1)}%</b>
                  <span>未到期*</span>
                </div>
              </div>
              <dl>
                {agingSegments.map(([key, label, color]) => (
                  <div key={key}>
                    <dt>
                      <i style={{ background: color }} />
                      {label}
                    </dt>
                    <dd>{formatMoney("", bucket[key])}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        );
      })}
      <p className="text-xs text-muted-foreground">
        * 含未定日期。按尾款到期日计算逾期，各币种独立统计。
      </p>
    </section>
  );
}

function TrendChart({
  months,
  currency,
  values,
}: {
  months: string[];
  currency: string;
  values: number[];
}) {
  const gradient = useId();
  const [picked, setPicked] = useState(5);
  const min = Math.min(0, ...values);
  const max = Math.max(1, ...values);
  const points = values.map((v, i) => ({
    x: 25 + i * 50,
    y: 103 - ((v - min) / (max - min)) * 86,
  }));
  const path = points
    .map(({ x, y }, i) => `${i ? "L" : "M"}${x},${y}`)
    .join(" ");
  const label = (i: number) => `${Number(months[i].slice(5))}月`;
  return (
    <div className="ds-sales-chart">
      <div className="ds-sales-readout tabular-nums" aria-live="polite">
        <span>
          {months[picked].slice(0, 4)} 年 {label(picked)}
        </span>
        <strong>{formatMoney(currency, values[picked])}</strong>
      </div>
      <div className="ds-sales-plot">
        <svg
          aria-hidden="true"
          viewBox="0 0 300 110"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="#8462ff" stopOpacity=".3" />
              <stop offset="1" stopColor="#8462ff" stopOpacity=".02" />
            </linearGradient>
          </defs>
          {[17, 46, 75, 104].map((y) => (
            <path
              key={y}
              d={`M0 ${y}H300`}
              stroke="#e7e6f1"
              strokeDasharray="3 4"
            />
          ))}
          <path d={path + " L275 104 H25 Z"} fill={`url(#${gradient})`} />
          <path
            d={path}
            stroke="#7456eb"
            strokeWidth="2.7"
            strokeLinejoin="round"
            fill="none"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <div
          className="ds-sales-months"
          role="group"
          aria-label={currency + " 月度销售额"}
        >
          {points.map(({ y }, i) => (
            <button
              key={months[i]}
              type="button"
              aria-pressed={picked === i}
              aria-label={months[i] + " " + formatMoney(currency, values[i])}
              onFocus={() => setPicked(i)}
              onMouseEnter={() => setPicked(i)}
              onClick={() => setPicked(i)}
            >
              <i style={{ top: (y / 110) * 100 + "%" }} />
              <span>{label(i)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
export function SalesTrendPanel() {
  const { sales, error } = useSales();
  return (
    <section className="ds-sales border">
      <h2>近 6 个月销售趋势</h2>
      {error ? (
        <p role="alert">销售数据暂时无法读取。</p>
      ) : !sales ? (
        <p>正在加载…</p>
      ) : !sales.series.length ? (
        <p>近 6 个月暂无已确认订单。</p>
      ) : (
        sales.series.map((series) => (
          <TrendChart key={series.currency} {...series} months={sales.months} />
        ))
      )}
      <p className="text-xs text-muted-foreground">
        按首次确认月份统计，缺少确认记录时按单据日期统计。
      </p>
    </section>
  );
}
