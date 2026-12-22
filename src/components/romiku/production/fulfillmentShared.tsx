import { useDataProvider, type RaRecord } from "ra-core";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { readRelated } from "../outbound/workflow";

export const fulfillmentConfig = {
  production: {
    resource: "romiku_production_orders",
    items: "romiku_production_items",
    path: "/production",
    label: "生产单",
    plural: "生产管理",
    foreignKey: "production_order_id",
  },
  packing: {
    resource: "romiku_packing_lists",
    items: "romiku_packing_items",
    path: "/packing-shipping",
    label: "装箱单",
    plural: "装箱与发运",
    foreignKey: "packing_list_id",
  },
};
export type FulfillmentKind = keyof typeof fulfillmentConfig;
export function OrderSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  const provider = useDataProvider();
  const query = useQuery({
    queryKey: ["fulfillment-orders"],
    queryFn: () => readRelated(provider, "romiku_orders", {}),
  });
  const [search, setSearch] = useState("");
  const label = (o: RaRecord) =>
    `${o.document_number || "未编号订单"} · ${o.counterparty_snapshot?.name ?? ""}`;
  const words = search.trim().toLowerCase();
  const shown = (query.data ?? []).filter(
    (o) => !words || o.id === value || label(o).toLowerCase().includes(words),
  );
  return (
    <div className="ds-order-select">
      <label>
        搜索订单
        <input
          className="rounded border p-2"
          aria-label="搜索订单"
          placeholder="输入单号或客户名搜索"
          value={search}
          disabled={query.isPending || !!query.error}
          onChange={(e) => {
            const next = e.target.value;
            setSearch(next);
            // One match left: pick it, so typing the order number is enough.
            const text = next.trim().toLowerCase();
            const matches = (query.data ?? []).filter((o) =>
              label(o).toLowerCase().includes(text),
            );
            if (text && matches.length === 1 && matches[0].id !== value)
              onChange(String(matches[0].id));
          }}
        />
      </label>
      <label className="block">
        订单{" "}
        <select
          className="rounded border p-2"
          aria-label="订单"
          required
          value={value}
          disabled={query.isPending || !!query.error}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">
            {words ? `找到 ${shown.length} 个订单，请选择` : "请选择订单"}
          </option>
          {shown.map((o) => (
            <option key={o.id} value={o.id}>
              {label(o)}
            </option>
          ))}
        </select>
      </label>
      {query.error && (
        <span role="alert">
          无法加载订单。{" "}
          <button type="button" onClick={() => query.refetch()}>
            重试
          </button>
        </span>
      )}
    </div>
  );
}
