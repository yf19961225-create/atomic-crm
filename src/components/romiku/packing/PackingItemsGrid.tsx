import { useIsMobile } from "@/hooks/use-mobile";
import {
  PhoneProducts,
  PhoneFields,
  type DocumentLine,
} from "../mobile/DocumentProducts";
import {
  saveDocumentAtomically,
  resolveDocumentSave,
  pendingDocumentIntent,
} from "../commercial/atomicDocumentSave";
import { useAppDraft } from "../updates/drafts";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { canonicalSkuSearch } from "../../../../shared/productCatalogQuery";
import { useDataProvider, type RaRecord } from "ra-core";
import { Button } from "@/components/ui/button";
import { ProductSnapshotImage } from "../products/ProductSnapshotImage";
import { ProductLibraryLookup } from "../commercial/ProductLibraryLookup";
import {
  packingQuantity,
  resolvePackingItemDefaults,
  packingItemPayload,
} from "./packingWorkflow";

type Row = RaRecord & { [key: string]: unknown };
const editable = [
  "cartons",
  "qty_per_carton",
  "length_cm",
  "width_cm",
  "height_cm",
  "carton_weight_kg",
];
const number = (value: unknown) => Number(value || 0);
type CatalogSnapshot = {
  sanity_product_id?: unknown;
  sku?: unknown;
  product_snapshot?: unknown;
  packing_snapshot?: unknown;
};
export function packingCatalogValues(
  snapshot: CatalogSnapshot,
): Record<string, unknown> {
  const defaults = resolvePackingItemDefaults(
    { quantity: 1, packing_snapshot: snapshot.packing_snapshot },
    1,
  );
  return {
    sanity_product_id: String(snapshot.sanity_product_id || ""),
    sku: String(snapshot.sku || ""),
    product_snapshot: structuredClone(
      (snapshot.product_snapshot as Record<string, unknown>) || {},
    ),
    ...defaults,
  };
}
export const packingColumnKeys = [
  "no",
  "sku",
  "name",
  "image",
  "specification",
  "cartons",
  "qty_per_carton",
  "unit",
  "quantity",
  "length_cm",
  "width_cm",
  "height_cm",
  "per_cbm",
  "carton_weight_kg",
  "total_cbm",
  "total_weight",
  "actions",
] as const;
// Product name and specification share the remaining space on wide screens.
const packingColumnWidths: Partial<
  Record<(typeof packingColumnKeys)[number], number>
> = {
  no: 44,
  sku: 112,
  image: 52,
  cartons: 64,
  qty_per_carton: 78,
  unit: 60,
  quantity: 76,
  length_cm: 70,
  width_cm: 70,
  height_cm: 70,
  per_cbm: 70,
  carton_weight_kg: 76,
  total_cbm: 90,
  total_weight: 102,
  actions: 52,
};

export function packingComputedValues(item: Row) {
  const perCbm =
    (number(item.length_cm) * number(item.width_cm) * number(item.height_cm)) /
    1_000_000;
  return {
    quantity: packingQuantity(item),
    perCbm: `${perCbm.toFixed(3)} m³`,
    totalCbm: `${(perCbm * number(item.cartons)).toFixed(3)} m³`,
    totalWeight: `${(number(item.carton_weight_kg) * number(item.cartons)).toFixed(2)} kg`,
  };
}

// Only the controls the user can edit and row membership define unsaved work.
function editableSnapshot(rows: Row[]) {
  return JSON.stringify(
    rows.map((row) => [
      String(row.id),
      ...editable.map((key) => number(row[key])),
      String((row.product_snapshot as Row)?.unit ?? ""),
    ]),
  );
}

export function PackingItemsGrid({
  parent,
  items,
  onSaved,
}: {
  parent: RaRecord;
  items: Row[];
  onSaved: () => Promise<unknown>;
}) {
  const provider = useDataProvider();
  const submittedDraft = useRef<string | null>(null);

  const nextProductRef = useRef<HTMLInputElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const rowInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const phone = useIsMobile();
  const [active, select] = useState<string | null>(null);
  const [locateText, setLocateText] = useState("");
  const [locateOpen, setLocateOpen] = useState(false);
  const [locateIndex, setLocateIndex] = useState(0);
  const [draft, setDraft] = useState<Row[]>(items.map((item) => ({ ...item })));
  const [baseline, setBaseline] = useState(items);
  const [revision, setRevision] = useState(Number(parent.revision));
  const hasUnsavedChanges =
    editableSnapshot(draft) !== editableSnapshot(baseline);
  const [saving, setSaving] = useState(false),
    [failure, setFailure] = useState(""),
    [menuId, setMenuId] = useState<string | null>(null),
    [pendingDelete, setPendingDelete] = useState<Row | null>(null);
  const incoming = useRef({ items, revision: parent.revision });
  useEffect(() => {
    if (
      incoming.current.items === items &&
      incoming.current.revision === parent.revision
    )
      return;
    incoming.current = { items, revision: parent.revision };
    if (!hasUnsavedChanges) {
      setDraft(items.map((item) => ({ ...item })));
      setBaseline(items);
      setRevision(Number(parent.revision));
    }
  }, [items, hasUnsavedChanges, parent.revision]);
  useEffect(() => {
    const id = pendingFocus.current;
    if (id && rowInputRefs.current[id]) {
      rowInputRefs.current[id]?.focus();
      pendingFocus.current = null;
    }
  }, [draft]);
  const matches = locateText.trim()
    ? draft
        .filter((item) => {
          const sku = String(item.sku || "");
          const name = String((item.product_snapshot as Row)?.name || "");
          return (
            canonicalSkuSearch(sku).includes(canonicalSkuSearch(locateText)) ||
            name.toLowerCase().includes(locateText.trim().toLowerCase())
          );
        })
        .sort(
          (a, b) =>
            Number(
              String(b.sku).toLowerCase() === locateText.trim().toLowerCase(),
            ) -
            Number(
              String(a.sku).toLowerCase() === locateText.trim().toLowerCase(),
            ),
        )
    : [];
  const locate = (id: string) => {
    if (phone) {
      select(id);
      return;
    }
    rowInputRefs.current[id]?.focus();
    rowInputRefs.current[id]?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
    setLocateOpen(false);
  };
  const advance = (event: KeyboardEvent<HTMLInputElement>, index: number) => {
    if (
      event.key !== "Enter" ||
      event.nativeEvent.isComposing ||
      event.keyCode === 229
    )
      return;
    event.preventDefault();
    if (event.repeat || saving) return;
    const next = draft[index + 1];
    if (next) locate(String(next.id));
    else if (!parent.order_id) {
      if (phone) select(null);
      nextProductRef.current?.focus();
      nextProductRef.current?.select();
    }
  };
  const edited = hasUnsavedChanges;
  const dirty =
    edited ||
    draft.some(
      (item) =>
        packingQuantity(item) > 0 &&
        number(item.quantity) !== packingQuantity(item),
    );
  useAppDraft(hasUnsavedChanges);
  const change = (row: number, key: string, value: string) =>
    setDraft((current) =>
      current.map((item, index) =>
        index === row ? { ...item, [key]: value } : item,
      ),
    );
  const inputValue = (value: unknown) =>
    value === 0 || value === "" || value == null ? "" : String(value);
  const changeUnit = (row: number, value: string) =>
    setDraft((current) =>
      current.map((item, index) =>
        index === row
          ? {
              ...item,
              product_snapshot: {
                ...((item.product_snapshot as Row) || {}),
                unit: value,
              },
            }
          : item,
      ),
    );
  const total = draft.reduce(
    (sum, item) => ({
      quantity: sum.quantity + packingQuantity(item),
      cartons: sum.cartons + number(item.cartons),
      cbm:
        sum.cbm +
        (number(item.length_cm) *
          number(item.width_cm) *
          number(item.height_cm) *
          number(item.cartons)) /
          1_000_000,
      weight: sum.weight + number(item.carton_weight_kg) * number(item.cartons),
    }),
    { quantity: 0, cartons: 0, cbm: 0, weight: 0 },
  );
  const addCatalogProduct = (snapshot: CatalogSnapshot) => {
    const values = packingCatalogValues(snapshot);
    if (
      !values.sku ||
      draft.some(
        (item) =>
          item.sanity_product_id === values.sanity_product_id ||
          item.sku === values.sku,
      )
    )
      return;
    const id = crypto.randomUUID();
    if (phone) select(id);
    else pendingFocus.current = id;
    setDraft((current) => [
      ...current,
      {
        ...values,
        id,
        source_order_item_id: null,
      },
    ]);
  };
  const labels = [
    "No.",
    "货号",
    "产品名称",
    "图片",
    "产品规格",
    "箱数",
    "Qty/Ctn",
    "Unit",
    "总数量",
    "长(cm)",
    "宽(cm)",
    "高(cm)",
    "CBM",
    "Weight",
    "Total CBM",
    "Total Weight",
    "操作",
  ];
  const renderLine = (item: Row, index: number) => {
    const computed = packingComputedValues(item);
    const input = (key: string) => (
      <input
        aria-label={`${key} ${item.sku}`}
        ref={
          key === "cartons"
            ? (element) => {
                rowInputRefs.current[String(item.id)] = element;
              }
            : undefined
        }
        onKeyDown={(event) => advance(event, index)}
        className="block w-full min-w-0 rounded border p-1 text-right"
        type="number"
        inputMode={phone ? "decimal" : undefined}
        min="0"
        step={key === "cartons" ? "1" : "any"}
        placeholder="0"
        value={inputValue(item[key])}
        onChange={(event) => change(index, key, event.target.value)}
      />
    );
    const calculated = (key: string, value: number | string) => (
      <input
        aria-label={`${key} ${item.sku}`}
        className="block w-full min-w-0 bg-transparent p-1 text-right tabular-nums"
        readOnly
        value={value}
      />
    );
    return (
      <tr className="border-t" key={String(item.id)}>
        <td className="p-2">{index + 1}</td>
        <td className="p-2">{String(item.sku || "")}</td>
        <td className="p-2">
          {String((item.product_snapshot as any)?.name || "")}
        </td>
        <td className="p-2">
          <ProductSnapshotImage
            itemId={item.id}
            sku={String(item.sku || "")}
            imageUrl={(item.product_snapshot as Row)?.image_url}
            sizeClassName="h-8 w-8"
          />
        </td>
        <td className="break-words p-2">
          {String((item.product_snapshot as Row)?.specification || "")}
        </td>
        <td className="min-w-0 p-1">{input("cartons")}</td>
        <td className="min-w-0 p-1">{input("qty_per_carton")}</td>
        <td className="min-w-0 p-1">
          <input
            aria-label={`unit ${item.sku}`}
            onKeyDown={(event) => advance(event, index)}
            className="block w-full min-w-0 rounded border p-1"
            value={String((item.product_snapshot as Row)?.unit || "")}
            onChange={(event) => changeUnit(index, event.target.value)}
          />
        </td>
        <td className="min-w-0 p-1">
          {calculated("quantity", computed.quantity)}
        </td>
        {["length_cm", "width_cm", "height_cm"].map((key) => (
          <td className="min-w-0 p-1" key={key}>
            {input(key)}
          </td>
        ))}
        <td className="min-w-0 p-1">
          {calculated("carton_cbm", computed.perCbm.replace(" m³", ""))}
        </td>
        <td className="min-w-0 p-1">{input("carton_weight_kg")}</td>
        <td className="min-w-0 p-1">
          {calculated("total_cbm", computed.totalCbm.replace(" m³", ""))}
        </td>
        <td className="min-w-0 p-1">
          {calculated(
            "total_weight_kg",
            computed.totalWeight.replace(" kg", ""),
          )}
        </td>
        <td className="relative p-1 text-center">
          <Button
            aria-label={`更多操作 ${item.sku}`}
            className="h-7 w-7 p-0"
            type="button"
            variant="ghost"
            onClick={() =>
              setMenuId((current) =>
                current === String(item.id) ? null : String(item.id),
              )
            }
          >
            ⋯
          </Button>
          {menuId === String(item.id) && (
            <div className="absolute right-0 z-10 mt-1 rounded border bg-background p-1 shadow">
              <Button
                className="whitespace-nowrap"
                type="button"
                variant="ghost"
                onClick={() => {
                  setMenuId(null);
                  select(null);
                  setPendingDelete(item);
                }}
              >
                从此装箱单删除
              </Button>
            </div>
          )}
        </td>
      </tr>
    );
  };
  const blankField = (
    <ProductLibraryLookup
      key={draft.length}
      wideCommercial
      inputRef={nextProductRef}
      capturePacking
      includeUnit
      onManualSku={() => undefined}
      onSelected={addCatalogProduct}
    />
  );
  const savePacking = async () => {
    setSaving(true);
    setFailure("");
    try {
      submittedDraft.current ??= editableSnapshot(draft);
      const result = await saveDocumentAtomically(provider, {
        kind: "packing",
        documentId: String(parent.id),
        expectedRevision: revision,
        header: {},
        items: draft.map((row, index) =>
          packingItemPayload({
            ...row,
            position: row.position ?? index + 1,
            quantity: packingQuantity(row),
            ...Object.fromEntries(
              editable.map((key) => [
                key,
                row[key] === ""
                  ? key === "qty_per_carton"
                    ? null
                    : 0
                  : key === "qty_per_carton" && row[key] == null
                    ? null
                    : Number(row[key] ?? 0),
              ]),
            ),
          }),
        ),
      });
      submittedDraft.current = null;
      setDraft(result.items);
      setBaseline(result.items);
      setRevision(result.revision);
      await onSaved();
    } catch (cause) {
      if (
        !(await pendingDocumentIntent(
          provider,
          "packing",
          String(parent.id),
        ).catch(() => true))
      )
        submittedDraft.current = null;
      setFailure(
        cause instanceof Error ? cause.message : "保存装箱产品项失败。",
      );
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className="ds-packing-lines space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">装箱产品项</h2>
        <div
          className="ds-packing-actions flex gap-2"
          data-idle={!dirty && !saving}
        >
          <Button
            type="button"
            variant="outline"
            disabled={!edited || saving}
            onClick={() => {
              setDraft(items.map((item) => ({ ...item })));
              setBaseline(items);
              setRevision(Number(parent.revision));
            }}
          >
            取消
          </Button>
          <Button
            type="button"
            disabled={!dirty || saving}
            onClick={savePacking}
          >
            保存
          </Button>
        </div>
      </div>
      {parent.order_id && !phone ? (
        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">
            已在创建时自动导入此订单全部剩余产品。
          </p>
          <div className="relative w-64 max-w-full">
            <input
              aria-label="搜索本单产品"
              placeholder="查找本单 SKU / 产品名称"
              className="w-full rounded border p-1"
              value={locateText}
              onChange={(event) => {
                setLocateText(event.target.value);
                setLocateOpen(true);
                setLocateIndex(0);
              }}
              onFocus={() => setLocateOpen(true)}
              onBlur={() => setLocateOpen(false)}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.keyCode === 229)
                  return;
                if (event.key === "Escape") {
                  event.preventDefault();
                  setLocateOpen(false);
                }
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setLocateIndex((i) => Math.min(i + 1, matches.length - 1));
                }
                if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setLocateIndex((i) => Math.max(i - 1, 0));
                }
                if (event.key === "Enter") {
                  event.preventDefault();
                  if (!event.repeat && locateOpen && matches[locateIndex])
                    locate(String(matches[locateIndex].id));
                }
              }}
            />
            {locateOpen && locateText.trim() && (
              <ul
                role="listbox"
                aria-label="本单产品结果"
                className="absolute z-20 max-h-80 w-full overflow-y-auto rounded border bg-background shadow-md"
              >
                {!matches.length && <li className="p-2">未找到本单产品</li>}
                {matches.map((item, index) => (
                  <li key={String(item.id)}>
                    <button
                      type="button"
                      aria-selected={locateIndex === index}
                      className={`flex h-10 w-full items-center gap-2 px-2 text-left hover:bg-muted ${locateIndex === index ? "bg-muted" : ""}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => locate(String(item.id))}
                    >
                      <ProductSnapshotImage
                        itemId={item.id}
                        sku={String(item.sku || "")}
                        imageUrl={(item.product_snapshot as Row)?.image_url}
                        sizeClassName="h-[30px] w-[30px] shrink-0"
                      />
                      <span className="min-w-0 truncate">
                        <strong>{String(item.sku)}</strong> ·{" "}
                        {String((item.product_snapshot as Row)?.name || "")}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
      {phone ? (
        <>
          <PhoneProducts
            active={active}
            select={(id) => {
              setMenuId(null);
              select(id);
            }}
            save={{ run: savePacking, disabled: !dirty || saving }}
            summary={
              <>
                <b>
                  {total.cartons} 箱 · {total.quantity} 件
                </b>
                <span>
                  {total.cbm.toFixed(3)} m³ {total.weight.toFixed(2)} kg
                </span>
              </>
            }
            lines={draft.map((item): DocumentLine => {
              const product = item.product_snapshot as Row;
              const computed = packingComputedValues(item);
              return {
                id: String(item.id),
                sku: String(item.sku || ""),
                image: product?.image_url,
                name: product?.name,
                caption:
                  (item.cartons ?? "—") +
                  " 箱 × " +
                  (item.qty_per_carton ?? "—"),
                value: computed.quantity + " " + (product?.unit || "件"),
                secondary: computed.totalCbm + " · " + computed.totalWeight,
                fields: [
                  ["规格", product?.specification],
                  [
                    "长 × 宽 × 高",
                    [item.length_cm, item.width_cm, item.height_cm]
                      .map((v) => v ?? "—")
                      .join(" × ") + " cm",
                  ],
                  ["每箱体积", computed.perCbm],
                  ["每箱重量 (kg)", item.carton_weight_kg],
                  ["总体积", computed.totalCbm],
                  ["总重量", computed.totalWeight],
                ],
              };
            })}
            editor={(i) => (
              <PhoneFields
                row={renderLine(draft[i], i)}
                labels={labels}
                skip={["No.", "货号", "产品名称", "图片"]}
              />
            )}
          />
          {!parent.order_id && (
            <div className="dp-add">
              <strong>从产品库添加产品</strong>
              {blankField}
            </div>
          )}
        </>
      ) : (
        <div className="romiku-items-scroll w-full min-w-0 overflow-x-auto">
          <table className="romiku-items-table w-full min-w-[1380px] table-fixed text-sm">
            <colgroup>
              {packingColumnKeys.map((key) => (
                <col key={key} style={{ width: packingColumnWidths[key] }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                {labels.map((label, index) => (
                  <th
                    className={`whitespace-nowrap p-2 ${index >= 5 && index <= 15 && index !== 7 ? "text-right" : "text-left"}`}
                    key={label}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {draft.map(renderLine)}
              {!parent.order_id && (
                <tr
                  className="border-t bg-muted/20"
                  aria-label="下一条装箱产品"
                >
                  <td className="p-2">{draft.length + 1}</td>
                  <td colSpan={2} className="p-1">
                    {blankField}
                  </td>
                  <td colSpan={14} className="p-2 text-muted-foreground">
                    从产品库添加产品
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="border-t font-semibold">
                <td colSpan={5}>合计</td>
                <td className="text-right">{total.cartons}</td>
                <td colSpan={2} />
                <td className="text-right">{total.quantity}</td>
                <td colSpan={5} />
                <td className="whitespace-nowrap text-right">
                  {total.cbm.toFixed(3)} m³
                </td>
                <td className="whitespace-nowrap text-right">
                  {total.weight.toFixed(2)} kg
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {pendingDelete && (
        <div
          className="flex items-center gap-2 rounded border p-3"
          role="alertdialog"
        >
          <p>确认从当前装箱单移除此产品？</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => setPendingDelete(null)}
          >
            返回
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => {
              setDraft((current) =>
                current.filter((item) => item.id !== pendingDelete.id),
              );
              setPendingDelete(null);
            }}
          >
            确认移除
          </Button>
        </div>
      )}
      {failure && (
        <div>
          <p role="alert">{failure}</p>
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                const result = await resolveDocumentSave(
                  provider,
                  "packing",
                  String(parent.id),
                );
                if (result) {
                  if (submittedDraft.current === editableSnapshot(draft))
                    setDraft(result.items);
                  submittedDraft.current = null;
                  setBaseline(result.items);
                  setRevision(result.revision);
                  setFailure("");
                  await onSaved();
                } else
                  setFailure(
                    "尚未查询到原保存结果，草稿已保留。请稍后再查询。",
                  );
              } catch (cause) {
                setFailure(
                  cause instanceof Error ? cause.message : "查询失败。",
                );
              } finally {
                setSaving(false);
              }
            }}
          >
            查询原保存结果
          </Button>
        </div>
      )}
    </section>
  );
}
