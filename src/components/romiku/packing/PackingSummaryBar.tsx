import type { ReactNode } from "react";
import { Link } from "react-router";
import { useGetOne, type RaRecord } from "ra-core";
import { statusLabel } from "../shared/workflowStatus";
import { statusTone } from "../shared/statusTone";
import { containerFit, packingTotals } from "./packingTotals";

const group = (value: number, digits = 0) =>
  value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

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

/** Header of a packing list: status, order, cartons, volume, weight, fit. */
export function PackingSummaryBar({
  record,
  items,
  actions,
}: {
  record: RaRecord;
  items: RaRecord[] | undefined;
  actions: ReactNode;
}) {
  const order = useGetOne(
    "romiku_orders",
    { id: record.order_id },
    { enabled: !!record.order_id, retry: false },
  );
  const totals = items ? packingTotals(items) : null;
  const fit = totals ? containerFit(totals.cbm) : null;
  return (
    <div
      data-packing-summary
      className="ds-surface ds-document-banner grid gap-3 rounded-xl border bg-card p-4 md:grid-cols-[minmax(0,1fr)_auto]"
    >
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-semibold">
            {record.document_number || "装箱单"}
          </h1>
          <span data-status-tone={statusTone(record.status)}>
            {statusLabel("packing", record.status)}
          </span>
          {totals && totals.missingSize > 0 && (
            <span className="ds-tag" data-tone="danger">
              {totals.missingSize} 行缺箱规
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <Fact label="订单">
            {record.order_id ? (
              <Link className="text-primary" to={`/orders/${record.order_id}`}>
                {order.data?.document_number || "查看订单"}
              </Link>
            ) : (
              "独立装箱单"
            )}
          </Fact>
          <Fact label="总箱数">
            {totals ? `${group(totals.cartons)} 箱` : "—"}
          </Fact>
          <Fact label="总体积">
            {totals ? `${group(totals.cbm, 2)} CBM` : "—"}
          </Fact>
          <Fact label="总毛重">
            {totals ? `${group(totals.weight, 1)} kg` : "—"}
          </Fact>
          <Fact label="建议柜型">
            {fit
              ? fit.left > 0
                ? `${fit.name}（还能装 ${group(fit.left, 1)} CBM）`
                : fit.name
              : "—"}
          </Fact>
          <Fact label="装箱日期">{String(record.packing_at || "—")}</Fact>
        </div>
      </div>
      <div className="flex flex-wrap items-start gap-2">{actions}</div>
    </div>
  );
}
