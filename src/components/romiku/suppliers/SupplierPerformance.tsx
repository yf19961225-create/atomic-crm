import { Link } from "react-router";
import { useDataProvider } from "ra-core";
import { useQuery } from "@tanstack/react-query";
import { statusLabel } from "../shared/workflowStatus";
import { statusTone } from "../shared/statusTone";
import { productionDueDateLabel } from "../production/productionDueDate";
import { ProductionDueHint } from "../production/ProductionKpis";
import { supplierDeliveryStats } from "./supplierStats";

const LIMIT = 200;

/** Read-only work history of one factory: production orders and delivery. */
export function SupplierPerformance({ supplierId }: { supplierId: string }) {
  const provider = useDataProvider();
  const query = useQuery({
    queryKey: ["supplier-performance", supplierId],
    retry: false,
    queryFn: async () => {
      const [productions, products] = await Promise.all([
        provider.getList("romiku_production_orders", {
          filter: { supplier_id: supplierId },
          pagination: { page: 1, perPage: LIMIT },
          sort: { field: "created_at", order: "DESC" },
        }),
        provider.getList("romiku_product_suppliers", {
          filter: { supplier_id: supplierId, active: true },
          pagination: { page: 1, perPage: 1 },
          sort: { field: "id", order: "ASC" },
        }),
      ]);
      const orderIds = [
        ...new Set(productions.data.map((p) => p.order_id).filter(Boolean)),
      ];
      const orders = orderIds.length
        ? (await provider.getMany("romiku_orders", { ids: orderIds })).data
        : [];
      return {
        productions: productions.data,
        orders: new Map(orders.map((o) => [String(o.id), o])),
        productCount: products.total ?? 0,
      };
    },
  });
  if (query.isPending) return <p role="status">正在加载合作记录…</p>;
  if (query.error)
    return <p className="text-muted-foreground">暂时无法加载合作记录。</p>;
  const { productions, orders, productCount } = query.data;
  const stats = supplierDeliveryStats(productions);
  return (
    <section aria-label="合作记录" className="space-y-3">
      <h2 className="text-xl font-semibold">合作记录</h2>
      <div className="flex flex-wrap gap-x-7 gap-y-2 rounded-xl border bg-card px-4 py-3 text-sm">
        <span>
          生产单 <b>{stats.total}</b> · 进行中 <b>{stats.ongoing}</b>
        </span>
        <span>
          准时收货{" "}
          <b>
            {stats.measured
              ? `${stats.onTime} / ${stats.measured}（${Math.round((stats.onTime / stats.measured) * 100)}%）`
              : "—"}
          </b>
        </span>
        <span>
          延误时平均晚 <b>{stats.averageDelay} 天</b>
        </span>
        <span>
          供应产品 <b>{productCount}</b> 个
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        准时率按"标记已收货"的日期和工厂交期比较。
      </p>
      <div className="ds-table-scroll overflow-auto rounded-xl border bg-card">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-muted-foreground">
              <th className="p-3 font-medium">生产单</th>
              <th className="p-3 font-medium">订单 / 客户</th>
              <th className="p-3 font-medium">状态</th>
              <th className="p-3 font-medium">工厂交期</th>
            </tr>
          </thead>
          <tbody>
            {productions.map((p) => {
              const order = orders.get(String(p.order_id));
              const buyer = order?.counterparty_snapshot as
                | Record<string, unknown>
                | undefined;
              return (
                <tr key={p.id} className="border-t">
                  <td className="p-3">
                    <Link
                      className="font-semibold text-primary"
                      to={`/production/${p.id}`}
                    >
                      {String(p.document_number || "未编号生产单")}
                    </Link>
                  </td>
                  <td className="p-3">
                    {order ? (
                      <Link className="text-primary" to={`/orders/${order.id}`}>
                        {String(order.document_number)}
                      </Link>
                    ) : (
                      "—"
                    )}
                    {buyer?.name ? (
                      <span className="block text-xs text-muted-foreground">
                        {String(buyer.name)}
                      </span>
                    ) : null}
                  </td>
                  <td className="p-3">
                    <span data-status-tone={statusTone(p.status)}>
                      {statusLabel("production", p.status)}
                    </span>
                  </td>
                  <td className="p-3">
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      {productionDueDateLabel(p.factory_due_at)}
                      <ProductionDueHint
                        due={p.factory_due_at}
                        status={p.status}
                      />
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {productions.length === 0 && (
          <p className="p-6 text-muted-foreground">还没有生产单。</p>
        )}
      </div>
    </section>
  );
}
