import type { ReactNode } from "react";
import { Link } from "react-router";
import { useGetList, useGetOne, type RaRecord } from "ra-core";
import { statusLabel } from "../shared/workflowStatus";
import { statusTone } from "../shared/statusTone";
import { formatMoney } from "../shared/displayFormat";
import { OrderDeliveryBadge } from "./InlineOrderDeliveryDate";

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

/**
 * Sticky header of the order page: status, money owed, delivery and terms at
 * a glance, with the page actions on the right.
 */
export function OrderSummaryBar({
  record,
  total,
  title,
  actions,
}: {
  record: RaRecord;
  total: number;
  title: string;
  actions: ReactNode;
}) {
  const totals = useGetOne(
    "romiku_order_totals",
    { id: record.id },
    { enabled: !!record.id, retry: false },
  );
  const remaining = totals.data
    ? Number(totals.data.remaining_amount)
    : undefined;
  const currency = String(record.currency || "");
  const buyer = record.counterparty_snapshot as
    | Record<string, unknown>
    | undefined;
  return (
    <div
      data-order-summary
      className="ds-surface ds-document-banner sticky top-0 z-10 grid gap-3 rounded-xl border bg-card p-4 md:grid-cols-[minmax(0,1fr)_auto]"
    >
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-semibold">{title}</h1>
          <span data-status-tone={statusTone(record.status)}>
            {statusLabel("order", record.status)}
          </span>
          <span className="text-muted-foreground">
            {[buyer?.name, buyer?.country].filter(Boolean).join(" · ")}
          </span>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <Fact label="合计">{formatMoney(currency, total)}</Fact>
          <Fact label="待收款">
            {remaining === undefined ? (
              "—"
            ) : remaining <= 0 ? (
              <span className="text-[#1d7a35]">已结清</span>
            ) : (
              <span className="text-[#b8480f]">
                {formatMoney(currency, remaining)}
              </span>
            )}
          </Fact>
          <Fact label="交期">
            <OrderDeliveryBadge record={record} />
          </Fact>
          <Fact label="订单日期">{String(record.document_date || "—")}</Fact>
          <Fact label="贸易条款">{String(record.price_term || "—")}</Fact>
        </div>
      </div>
      <div className="flex flex-wrap items-start gap-2">{actions}</div>
    </div>
  );
}

type Step = {
  label: string;
  to?: string;
  state: "done" | "current" | "todo";
};

const stepClass = {
  done: "border-border text-[#1d7a35]",
  current: "border-primary bg-accent font-semibold text-primary",
  todo: "border-dashed text-muted-foreground",
};

/** Quote → PI → Order → Production → Packing, each step clickable. */
export function OrderFlowChain({ record }: { record: RaRecord }) {
  const filter = { order_id: record.id };
  const page = { page: 1, perPage: 1 };
  const productions = useGetList(
    "romiku_production_orders",
    {
      filter,
      pagination: page,
    },
    { retry: false },
  );
  const packings = useGetList(
    "romiku_packing_lists",
    {
      filter,
      pagination: page,
    },
    { retry: false },
  );
  const count = (total?: number) => total ?? 0;
  const steps: Step[] = [
    record.source_quote_id
      ? {
          label: "✓ 报价",
          to: `/quotes/${record.source_quote_id}`,
          state: "done",
        }
      : { label: "报价（直接下单）", state: "todo" },
    record.source_pi_id
      ? { label: "✓ PI", to: `/pi/${record.source_pi_id}`, state: "done" }
      : { label: "PI（无）", state: "todo" },
    { label: "● 订单", state: "current" },
    count(productions.total)
      ? {
          label: `生产 ${productions.total} 单`,
          to: `/production?order=${record.id}`,
          state: "done",
        }
      : {
          label: "生产（未开始）",
          to: `/production/new?order=${record.id}`,
          state: "todo",
        },
    count(packings.total)
      ? {
          label: `装箱 ${packings.total} 单`,
          to: `/packing-shipping?order=${record.id}`,
          state: "done",
        }
      : {
          label: "装箱（未开始）",
          to: `/packing-shipping?order=${record.id}`,
          state: "todo",
        },
  ];
  return (
    <nav
      aria-label="单据流程"
      className="flex flex-wrap items-center gap-1 text-sm"
    >
      {steps.map((step, index) => (
        <span key={step.label} className="inline-flex items-center gap-1">
          {index > 0 && <span className="text-muted-foreground">→</span>}
          {step.to ? (
            <Link
              to={step.to}
              className={`rounded-full border px-2.5 py-0.5 no-underline ${stepClass[step.state]}`}
            >
              {step.label}
            </Link>
          ) : (
            <span
              aria-current={step.state === "current" ? "step" : undefined}
              className={`rounded-full border px-2.5 py-0.5 ${stepClass[step.state]}`}
            >
              {step.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  );
}
