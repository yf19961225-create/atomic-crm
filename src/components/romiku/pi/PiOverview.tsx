import type { ReactNode } from "react";
import { Link } from "react-router";
import { useGetList, type RaRecord } from "ra-core";
import { statusLabel } from "../shared/workflowStatus";
import { statusTone } from "../shared/statusTone";
import {
  daysBetween,
  formatMoney,
  shanghaiDay,
  shanghaiToday,
  shortDay,
} from "../shared/displayFormat";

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

const settledPiStatuses = new Set(["confirmed", "cancelled"]);

/** Validity countdown of a PI; hidden once the PI is confirmed or cancelled. */
export function PiValidity({
  record,
  today = shanghaiToday(),
}: {
  record: RaRecord;
  today?: string;
}) {
  const terms = record.terms_snapshot as Record<string, unknown> | undefined;
  const day = shanghaiDay(terms?.valid_until);
  if (!day) return <>—</>;
  const left = daysBetween(today, day);
  return (
    <span className="inline-flex items-center gap-1.5">
      {shortDay(day, today)}
      {!settledPiStatuses.has(String(record.status)) &&
        (left >= 0 ? (
          <span className="ds-tag" data-tone={left <= 3 ? "warn" : undefined}>
            还剩 {left} 天
          </span>
        ) : (
          <span className="ds-tag" data-tone="danger">
            已过期
          </span>
        ))}
    </span>
  );
}

/** Sticky header of the PI page: status, totals, deposit and validity. */
export function PiSummaryBar({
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
  const currency = String(record.currency || "");
  const buyer = record.counterparty_snapshot as
    | Record<string, unknown>
    | undefined;
  const depositPercent = Number(record.deposit_percent ?? 0);
  const deposit = Math.round(total * depositPercent) / 100;
  return (
    <div
      data-pi-summary
      className="ds-surface ds-document-banner sticky top-0 z-10 grid gap-3 rounded-xl border bg-card p-4 md:grid-cols-[minmax(0,1fr)_auto]"
    >
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-semibold">{title}</h1>
          <span data-status-tone={statusTone(record.status)}>
            {statusLabel("pi", record.status)}
          </span>
          <span className="text-muted-foreground">
            {[buyer?.name, buyer?.country].filter(Boolean).join(" · ")}
          </span>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <Fact label="合计">{formatMoney(currency, total)}</Fact>
          <Fact label={`定金 ${depositPercent}%`}>
            {depositPercent > 0 ? formatMoney(currency, deposit) : "—"}
          </Fact>
          <Fact label="有效期">
            <PiValidity record={record} />
          </Fact>
          <Fact label="贸易条款">{String(record.price_term || "—")}</Fact>
          <Fact label="开单日期">{String(record.document_date || "—")}</Fact>
        </div>
      </div>
      <div className="flex flex-wrap items-start gap-2">{actions}</div>
    </div>
  );
}

const chip = "rounded-full border px-2.5 py-0.5 no-underline";
const done = `${chip} text-[#1d7a35]`;
const todo = `${chip} border-dashed text-muted-foreground`;

/** Quote → PI → Order, each step clickable when it exists. */
export function PiFlowChain({ record }: { record: RaRecord }) {
  const orders = useGetList(
    "romiku_orders",
    {
      filter: { source_pi_id: record.id },
      pagination: { page: 1, perPage: 1 },
      sort: { field: "created_at", order: "DESC" },
    },
    { retry: false },
  );
  const order = orders.data?.[0];
  return (
    <nav
      aria-label="单据流程"
      className="flex flex-wrap items-center gap-1 text-sm"
    >
      {record.source_quote_id ? (
        <Link to={`/quotes/${record.source_quote_id}`} className={done}>
          ✓ 报价
        </Link>
      ) : (
        <span className={todo}>报价（无）</span>
      )}
      <span className="text-muted-foreground">→</span>
      <span
        aria-current="step"
        className={`${chip} border-primary bg-accent font-semibold text-primary`}
      >
        ● PI
      </span>
      <span className="text-muted-foreground">→</span>
      {order ? (
        <Link to={`/orders/${order.id}`} className={done}>
          {`✓ 订单 ${order.document_number ?? ""}`.trim()}
        </Link>
      ) : (
        <span className={todo}>订单（客户确认后生成）</span>
      )}
    </nav>
  );
}
