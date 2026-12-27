import { useAppDraft } from "../updates/drafts";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useGetOne, type RaRecord } from "ra-core";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  readProductionAllocations,
  AllocationDetails,
} from "./productionAllocation";
import { copyOrderProductionInstructions } from "../marking/productionInstructions";
import { OrderSelect } from "./fulfillmentShared";
import { ProductionWorkbench } from "./ProductionWorkbench";
import { savedBuyerName } from "./productionWorkspace";
import { ProductSnapshotImage } from "../products/ProductSnapshotImage";
const itemColumns = [
  { label: "选择", width: 60 },
  { label: "图片", width: 64 },
  { label: "SKU / 产品" },
  { label: "箱数", width: 76, numeric: true },
  { label: "订单数量", width: 96, numeric: true },
  { label: "已安排", width: 84, numeric: true },
  { label: "剩余", width: 76, numeric: true },
  { label: "本次生产数量", width: 136, numeric: true },
];

export function ProductionCreate() {
  const [params] = useSearchParams(),
    lockedOrder = params.get("order");
  const [initialOrder] = useState(lockedOrder || "");
  const [created, setCreated] = useState(false);
  const [orderId, setOrderId] = useState(lockedOrder || ""),
    [selection, setSelection] = useState<Record<string, string>>({}),
    [draft, setDraft] = useState<{
      record: RaRecord;
      items: RaRecord[];
      order: RaRecord;
    } | null>(null),
    [failure, setFailure] = useState("");
  const selectionDirty =
    !created &&
    (draft !== null ||
      orderId !== initialOrder ||
      Object.keys(selection).length > 0);
  useAppDraft(selectionDirty);
  const order = useGetOne(
    "romiku_orders",
    { id: orderId },
    { enabled: !!orderId },
  );
  const items = useQuery({
    queryKey: ["production-allocations", orderId],
    queryFn: () => readProductionAllocations(orderId),
    enabled: !!orderId,
  });
  useEffect(() => {
    if (!items.data) return;
    const available = new Set(
      items.data
        .filter((i) => i.unallocated_quantity > 0)
        .map((i) => String(i.id)),
    );
    setSelection((old) => {
      const entries = Object.entries(old).filter(([id]) => available.has(id));
      return entries.length === Object.keys(old).length
        ? old
        : Object.fromEntries(entries);
    });
  }, [items.data]);
  // Products still to schedule come first; fully scheduled ones sink below.
  const rows = [...(items.data ?? [])].sort(
    (a, b) =>
      Number(a.unallocated_quantity <= 0) - Number(b.unallocated_quantity <= 0),
  );
  const open = rows.filter((i) => i.unallocated_quantity > 0);
  const allSelected =
    open.length > 0 && open.every((i) => selection[String(i.id)] !== undefined);
  const selectAll = (checked: boolean) =>
    setSelection(
      checked
        ? Object.fromEntries(
            open.map((i) => [
              String(i.id),
              selection[String(i.id)] ??
                String(Math.max(0, i.unallocated_quantity)),
            ]),
          )
        : {},
    );
  function next() {
    try {
      if (!order.data || !items.data) throw new Error("请先载入订单与产品。");
      const lines = items.data
        .filter((i) => selection[String(i.id)] !== undefined)
        .map((i) => {
          const quantity = Number(selection[String(i.id)]);
          if (!Number.isFinite(quantity) || quantity <= 0)
            throw new Error("生产数量必须大于零。");
          if (quantity > Number(i.unallocated_quantity))
            throw new Error(
              `${i.sku} 本次数量不能超过剩余 ${Math.max(0, i.unallocated_quantity)}。`,
            );
          return {
            id: crypto.randomUUID(),
            isNew: true,
            source_order_item_id: i.id,
            sku: i.sku,
            quantity,
            product_snapshot: structuredClone(i.product_snapshot || {}),
            packaging_snapshot: structuredClone(i.packing_snapshot || {}),
            marking_override: { mode: "inherit" },
          };
        });
      if (!lines.length) throw new Error("请至少选择一个产品。");
      setDraft({
        order: structuredClone(order.data),
        record: {
          id: "new",
          order_id: orderId,
          status: "pending_send",
          marking_snapshot: copyOrderProductionInstructions(order.data),
        },
        items: lines,
      });
      setFailure("");
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "无法打开编辑工作台。");
    }
  }
  if (draft)
    return (
      <ProductionWorkbench
        record={draft.record}
        items={draft.items}
        order={draft.order}
        isNew
        selectionDirty={selectionDirty}
        onCancel={() => setDraft(null)}
        onSaved={async () => {}}
        onCommitted={() => setCreated(true)}
      />
    );
  return (
    <section className="ds-page ds-create-page space-y-4">
      <Link
        className="underline"
        to={lockedOrder ? `/orders/${lockedOrder}` : "/production"}
      >
        返回{lockedOrder ? "所属订单" : "生产管理"}
      </Link>
      <h1 className="text-3xl font-semibold">新建生产单</h1>
      <p>
        先选择产品和本次数量，再一次编辑统一要求及全部产品；点击保存后才创建生产单。
      </p>
      {lockedOrder ? (
        <p>
          所属订单：
          <Link className="underline" to={`/orders/${lockedOrder}`}>
            {order.data?.document_number || "正在加载订单…"}
          </Link>{" "}
          · {savedBuyerName(order.data)}
        </p>
      ) : (
        <OrderSelect
          value={orderId}
          onChange={(id) => {
            setOrderId(id);
            setSelection({});
          }}
        />
      )}
      {(items.error || order.error) && (
        <p role="alert">
          无法读取所属订单与产品。
          <Button
            onClick={() => {
              void items.refetch();
              void order.refetch();
            }}
          >
            重试
          </Button>
        </p>
      )}
      {open.length > 0 && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={(e) => selectAll(e.target.checked)}
          />
          全选还没安排完的产品（{open.length} 个，数量默认填剩余）
        </label>
      )}
      <div className="romiku-items-scroll w-full min-w-0 overflow-x-auto rounded border">
        <table className="dp-allocate romiku-items-table w-full min-w-[760px] table-fixed text-left text-sm">
          <colgroup>
            {itemColumns.map((column) => (
              <col key={column.label} style={{ width: column.width }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {itemColumns.map((column) => (
                <th
                  key={column.label}
                  className={column.numeric ? "text-right" : "text-left"}
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => (
              <tr
                key={i.id}
                className={`border-t ${i.unallocated_quantity <= 0 ? "bg-muted text-muted-foreground" : ""}`}
              >
                <td className="p-3">
                  <input
                    type="checkbox"
                    disabled={i.unallocated_quantity <= 0}
                    aria-label={`选择 ${i.sku}`}
                    checked={selection[String(i.id)] !== undefined}
                    onChange={(e) =>
                      setSelection((old) =>
                        e.target.checked
                          ? {
                              ...old,
                              [i.id]: String(
                                Math.max(0, i.unallocated_quantity),
                              ),
                            }
                          : Object.fromEntries(
                              Object.entries(old).filter(
                                ([id]) => id !== String(i.id),
                              ),
                            ),
                      )
                    }
                  />
                </td>
                <td className="p-3">
                  <ProductSnapshotImage
                    sku={i.sku}
                    imageUrl={i.product_snapshot?.image_url}
                  />
                </td>
                <td className="p-3">
                  {i.sku} · {i.product_snapshot?.name}
                  {i.unallocated_quantity <= 0 && <p>已全部安排</p>}
                  <AllocationDetails item={i} />
                </td>
                <td className="p-3 text-right">
                  {i.packing_snapshot?.cartons ??
                    i.packing_snapshot?.carton_qty ??
                    "—"}
                </td>
                <td className="p-3 text-right">{i.ordered_quantity}</td>
                <td className="p-3 text-right">{i.production_quantity}</td>
                <td className="p-3 text-right">
                  {Math.max(0, i.unallocated_quantity)}
                </td>
                <td className="p-3 text-right">
                  <input
                    className="w-full min-w-0 rounded border p-1 text-right"
                    type="number"
                    min="0.0001"
                    step="any"
                    max={Math.max(0, i.unallocated_quantity)}
                    aria-label={`生产数量 ${i.sku}`}
                    disabled={i.unallocated_quantity <= 0}
                    placeholder={
                      i.unallocated_quantity > 0
                        ? String(Math.max(0, i.unallocated_quantity))
                        : undefined
                    }
                    value={selection[String(i.id)] ?? ""}
                    onChange={(e) => {
                      // Typing a quantity selects the product; clearing it
                      // unselects it.
                      const value = e.target.value;
                      setSelection((old) =>
                        value === ""
                          ? Object.fromEntries(
                              Object.entries(old).filter(
                                ([id]) => id !== String(i.id),
                              ),
                            )
                          : { ...old, [i.id]: value },
                      );
                    }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {orderId && items.isPending && <p>正在加载订单产品…</p>}
      {items.data?.length === 0 && <p>此订单没有产品项。</p>}
      <p className="text-sm text-muted-foreground">
        已取消生产单不占用额度；已归档或已完成生产单仍计入已安排数量。
      </p>
      {failure && <p role="alert">{failure}</p>}
      <Button
        disabled={
          !Object.keys(selection).length || !!items.error || !order.data
        }
        onClick={next}
      >
        下一步：编辑整张生产单
      </Button>
      {Object.keys(selection).length > 0 && (
        <span className="ml-3 text-sm text-muted-foreground">
          已选 {Object.keys(selection).length} 个产品
        </span>
      )}
    </section>
  );
}
