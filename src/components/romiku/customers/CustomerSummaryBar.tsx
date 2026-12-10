import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useDataProvider, type RaRecord } from "ra-core";
import { statusTone } from "../shared/statusTone";
import {
  daysBetween,
  formatMoney,
  shanghaiToday,
} from "../shared/displayFormat";
import { ContactLinks, localTime } from "../inquiries/inquiryListExtras";
import { BusinessLink } from "./CustomerBusinessHistory";
import {
  IDLE_WARN_DAYS,
  customerReceivables,
  lastActivityDay,
} from "./customerSummary";
import type { HistoryResponse } from "./customerBusinessApi";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="text-xs text-muted-foreground">
      {label}
      <div className="text-[15px] font-semibold tabular-nums text-foreground">
        {children}
      </div>
    </div>
  );
}

function useCustomerActivity(customerId: unknown) {
  const provider = useDataProvider();
  return useQuery({
    queryKey: ["customer-summary-bar", customerId],
    retry: false,
    queryFn: async () => {
      const filter = { formal_customer_id: customerId };
      const latest = { page: 1, perPage: 1 };
      const byDate = { field: "document_date", order: "DESC" as const };
      const [orders, quote, pi] = await Promise.all([
        provider.getList("romiku_order_totals", {
          filter,
          pagination: { page: 1, perPage: 200 },
          sort: byDate,
        }),
        provider.getList("romiku_quotes", {
          filter,
          pagination: latest,
          sort: byDate,
        }),
        provider.getList("romiku_pis", {
          filter,
          pagination: latest,
          sort: byDate,
        }),
      ]);
      return {
        receivables: customerReceivables(orders.data),
        lastDay: lastActivityDay([
          orders.data[0]?.document_date,
          quote.data[0]?.document_date,
          pi.data[0]?.document_date,
        ]),
      };
    },
  });
}

/** Header of the customer page: who, how much, what is owed, how recent. */
export function CustomerSummaryBar({
  record,
  customer,
  summary,
  today = shanghaiToday(),
}: {
  record: RaRecord;
  customer: RaRecord;
  summary: HistoryResponse["summary"] | undefined;
  today?: string;
}) {
  const activity = useCustomerActivity(record.id);
  const lastDay = activity.data?.lastDay;
  const idleDays = lastDay ? daysBetween(lastDay, today) : null;
  const time = localTime(customer.country);
  const receivables = activity.data?.receivables;
  return (
    <section
      aria-label="客户摘要"
      className="ds-surface space-y-3 rounded-xl border bg-card p-4"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <h2 className="text-2xl font-semibold">
          {customer.name}
          {customer.brand && ` · ${customer.brand}`}
        </h2>
        <span
          data-status-tone={statusTone(
            record.status === "inactive" ? "cancelled" : "completed",
          )}
        >
          {record.status === "inactive" ? "停用" : "启用"}
        </span>
        {idleDays !== null && idleDays >= IDLE_WARN_DAYS && (
          <span className="ds-tag" data-tone="warn">
            {idleDays} 天没有新单据
          </span>
        )}
        <span className="text-muted-foreground">
          {customer.country || "国家未填写"}
          {time && ` · 当地 ${time}`}
        </span>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <Fact label="累计订单金额">
          {summary?.totals.length
            ? summary.totals
                .map((t) => formatMoney(t.currency, t.amount))
                .join(" / ")
            : "—"}
        </Fact>
        <Fact label="订单">
          {summary
            ? `${summary.order_count} 单 · 进行中 ${summary.in_progress}`
            : "—"}
        </Fact>
        <Fact label="待收款">
          {receivables === undefined ? (
            "—"
          ) : receivables.length ? (
            <span className="text-[#b8480f]">
              {receivables
                .map((r) => formatMoney(r.currency, r.amount))
                .join(" / ")}
            </span>
          ) : (
            <span className="text-[#1d7a35]">已结清</span>
          )}
        </Fact>
        <Fact label="最近下单">
          {summary?.latest ? (
            <span className="inline-flex gap-1.5">
              {summary.latest.document_date}
              <BusinessLink kind="order" record={summary.latest} />
            </span>
          ) : (
            "—"
          )}
        </Fact>
        <Fact
          label={customer.contact ? `联系人 · ${customer.contact}` : "联系人"}
        >
          <span className="block max-w-64 text-sm font-normal">
            <ContactLinks record={customer} />
          </span>
        </Fact>
      </div>
      <p className="text-xs text-muted-foreground">
        金额按币种分别统计，不做汇率换算；包含草稿、不含取消或作废订单。
      </p>
    </section>
  );
}
