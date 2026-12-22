import { CustomerMarkImport } from "./CustomerMarkImport";
import { ProductionSupplierSelect } from "./ProductionSupplierSelect";
import { ProductionDueControls } from "../workbench/ProductionDueControls";
import {
  safeRollbackEnabled,
  mayEditFactoryDue,
} from "../workbench/rollbackPolicy";
import { RomikuDatePicker } from "../shared/RomikuDatePicker";
import { productionDraftSnapshot } from "./productionDraftSnapshot";
import {
  productionDueDateInput,
  productionDueDateLabel,
} from "./productionDueDate";
import {
  ProductionBarcode,
  BarcodePaste,
  BARCODE_NOTE,
} from "./ProductionBarcode";
import { ProductionNavigationGuard } from "./ProductionNavigationGuard";
import { ProductSnapshotImage } from "../products/ProductSnapshotImage";
import { fillBlanksFromLibrary, lineHasBlanks } from "./fillFromLibrary";
import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useDataProvider, type RaRecord } from "ra-core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { RecordDelete } from "../shared/RecordDelete";
import {
  readProductionAllocations,
  AllocationDetails,
  AllocationBlocker,
  documentCapacity,
  type AllocationIssue,
} from "./productionAllocation";
import {
  productionStatusChoices,
  productionStatusLabel,
} from "../commercialLabels";
import {
  InstructionUploadContext,
  validateLabels,
} from "../marking/InstructionLabelsEditor";
import {
  copyOrderProductionInstructions,
  normalizeProductionInstructions,
  normalizeItemMarkingOverride,
  ITEM_XLSX_WARNING,
  validateItemMarkingImages,
} from "../marking/productionInstructions";
import {
  productionSuffix,
  savedBuyerName,
  saveProductionWorkspace,
  workspaceExpected,
} from "./productionWorkspace";
import {
  ProductionInstructionsFields,
  ResolvedItemInstructions,
  SharedInstructionsSummary,
  ItemOverrideFields,
} from "./ProductionInstructionsFields";

const itemColumns = [
  { label: "SKU", width: 136 },
  { label: "产品" },
  { label: "图片", width: 92 },
  { label: "产品规格" },
  { label: "箱数", width: 76, numeric: true },
  { label: "装箱数", width: 76, numeric: true },
  { label: "总数量", width: 84, numeric: true },
  { label: "条形码", width: 200 },
  { label: "操作", width: 76 },
];

export function ProductionWorkbench({
  record,
  items,
  order,
  isNew = false,
  selectionDirty = false,
  onCancel,
  onSaved,
  onCommitted,
  onExport,
  exporting = false,
}: {
  record: RaRecord;
  items: RaRecord[];
  order: RaRecord;
  isNew?: boolean;
  selectionDirty?: boolean;
  onCancel?: () => void;
  onSaved: () => Promise<unknown>;
  onCommitted?: () => void;
  onExport?: () => void;
  exporting?: boolean;
}) {
  const inFlight = useRef(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const committed = useRef(false);
  const provider = useDataProvider(),
    cache = useQueryClient(),
    navigate = useNavigate();
  const [draft, setDraft] = useState(() => structuredClone(record)),
    [lines, setLines] = useState(() => structuredClone(items));
  const [baseline, setBaseline] = useState(() =>
    productionDraftSnapshot(record, items),
  );
  const [base, setBase] = useState(() => workspaceExpected(record, items));
  const [editing, setEditing] = useState(isNew),
    [busy, setBusy] = useState(false),
    [uploads, setUploads] = useState(0),
    [failure, setFailure] = useState(""),
    [message, setMessage] = useState("");
  const [special, setSpecial] = useState<string | null>(null),
    [confirmReload, setConfirmReload] = useState(false),
    [overAssigned, setOverAssigned] = useState<{
      message: string;
      issues: AllocationIssue[];
    } | null>(null),
    [editingInstructions, setEditingInstructions] = useState(false);
  const source = useQuery({
    queryKey: ["production-allocations", order.id],
    queryFn: () => readProductionAllocations(String(order.id)),
    enabled: editing,
  });
  const profile = normalizeProductionInstructions(draft.marking_snapshot),
    disabled = busy || uploads > 0;
  const dirty =
    editing &&
    (selectionDirty || productionDraftSnapshot(draft, lines) !== baseline);
  function start() {
    committed.current = false;
    setDraft(structuredClone(record));
    setLines(structuredClone(items));
    setBase(workspaceExpected(record, items));
    setBaseline(productionDraftSnapshot(record, items));
    setEditing(true);
    setEditingInstructions(false);
    setFailure("");
    setMessage("");
  }
  function cancel() {
    if (isNew) {
      onCancel?.();
      return;
    }
    setDraft(structuredClone(record));
    setLines(structuredClone(items));
    setEditing(false);
    setEditingInstructions(false);
    setSpecial(null);
    setConfirmReload(false);
    setOverAssigned(null);
    setFailure("");
  }
  const [filling, setFilling] = useState(false),
    [fillMessage, setFillMessage] = useState("");
  async function fillBlanks() {
    setFilling(true);
    setFillMessage("");
    try {
      const result = await fillBlanksFromLibrary(lines, source.data ?? []);
      setLines(result.lines);
      setFillMessage(
        `已补全 ${result.filled} 个产品。` +
          (result.missing.length
            ? `产品库里没找到：${result.missing.join("、")}。`
            : ""),
      );
    } finally {
      setFilling(false);
    }
  }
  /**
   * Cartons follow quantity ÷ per-carton (rounded up) when both are set, but
   * only while cartons is empty or still equal to that automatic value, so a
   * carton count typed by hand is kept.
   */
  function changePacking(
    line: RaRecord,
    patch: { quantity?: string; qty_per_carton?: string },
  ) {
    const packaging = line.packaging_snapshot || {};
    const autoCartons = (quantity: unknown, perCarton: unknown) =>
      Number(quantity) > 0 && Number(perCarton) > 0
        ? Math.ceil(Number(quantity) / Number(perCarton))
        : null;
    const current = packaging.cartons ?? packaging.carton_qty;
    const followsAuto =
      current == null ||
      String(current).trim() === "" ||
      Number(current) === autoCartons(line.quantity, packaging.qty_per_carton);
    const next = autoCartons(
      patch.quantity ?? line.quantity,
      patch.qty_per_carton ?? packaging.qty_per_carton,
    );
    change(line.id, {
      ...(patch.quantity !== undefined ? { quantity: patch.quantity } : {}),
      packaging_snapshot: {
        ...packaging,
        ...(patch.qty_per_carton !== undefined
          ? { qty_per_carton: patch.qty_per_carton }
          : {}),
        ...(followsAuto && next !== null ? { cartons: String(next) } : {}),
      },
    });
  }
  function change(id: RaRecord["id"], patch: Partial<RaRecord>) {
    setLines((rows) => rows.map((i) => (i.id === id ? { ...i, ...patch } : i)));
    setOverAssigned(null);
  }
  async function save() {
    if (inFlight.current) return;
    // Capture the visible value before disabling the form, including a just-committed IME edit.
    const name = nameInput.current?.value;
    const submitted =
      name !== undefined && name !== (draft.name ?? "")
        ? { ...draft, name }
        : draft;
    if (submitted !== draft) setDraft(submitted);
    inFlight.current = true;
    setBusy(true);
    setFailure("");
    setMessage("");
    try {
      validateLabels(
        [profile.front_mark, profile.side_mark, profile.small_label].map(
          (m, i) => ({ ...m, id: String(i), type: "common" }),
        ),
      );
      validateLabels(profile.additional_labels);
      for (const line of lines) {
        validateItemMarkingImages(line.marking_override);
        const own = normalizeItemMarkingOverride(line.marking_override);
        if (own.mode !== "inherit") validateLabels(own.labels);
        if (own.mode === "replace")
          validateLabels(
            [own.front_mark, own.side_mark].map((m, i) => ({
              ...m,
              id: String(i),
              type: "mark",
            })),
          );
      }
      const result = await saveProductionWorkspace(
        { ...submitted, marking_snapshot: profile },
        lines,
        isNew ? { order_updated_at: order.updated_at } : base,
        isNew,
      );
      if (!result.ok) {
        if (result.code === "OVER_ASSIGNED")
          setOverAssigned({
            message: result.message || "生产安排超过订单数量。",
            issues: result.dependencies || [],
          });
        else setFailure(result.message || "保存失败。");
        return;
      }
      committed.current = true;
      setBaseline(productionDraftSnapshot(submitted, lines));
      onCommitted?.();
      setEditing(false);
      setEditingInstructions(false);
      setConfirmReload(false);
      setSpecial(null);
      setOverAssigned(null);
      await cache.invalidateQueries();
      await onSaved();
      setMessage("整张生产单已保存。");
      if (isNew) navigate(`/production/${result.id}`, { replace: true });
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "保存失败，请重试。");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  const visible = editing ? lines : items,
    shownProfile = editing
      ? profile
      : normalizeProductionInstructions(record.marking_snapshot);
  return (
    <InstructionUploadContext.Provider
      value={(active) => setUploads((n) => Math.max(0, n + (active ? 1 : -1)))}
    >
      <section className="ds-production-editor min-w-0 space-y-5">
        <ProductionNavigationGuard
          active={dirty}
          busy={disabled}
          committed={committed}
        />
        <Link className="underline" to="/production">
          返回生产管理
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p>
              所属订单：
              <Link className="underline" to={`/orders/${order.id}`}>
                {order.document_number || "订单编号未填写"}
              </Link>
            </p>
            <h1 className="break-words text-3xl font-semibold">
              ↳{" "}
              {isNew
                ? "新建生产单"
                : record.name?.trim() ||
                  productionSuffix(
                    record.document_number,
                    order.document_number,
                  )}
            </h1>
            <p>客户：{savedBuyerName(order)}</p>
            {!isNew && (
              <p className="flex items-center gap-2">
                供应商：
                <ProductionSupplierSelect
                  productionId={String(record.id)}
                  supplierId={record.supplier_id}
                  skus={lines.map((line) => String(line.sku ?? ""))}
                  disabled={editing}
                />
              </p>
            )}
            {!isNew && (
              <p className="text-muted-foreground text-sm">
                {record.document_number} ·{" "}
                {productionStatusLabel(record.status)}
              </p>
            )}
            {!isNew &&
              (safeRollbackEnabled() ? (
                <p>工厂交期：{productionDueDateLabel(record.factory_due_at)}</p>
              ) : (
                <ProductionDueControls productionId={String(record.id)} />
              ))}
          </div>
          <div className="flex gap-2">
            {editing ? (
              <>
                <Button disabled={disabled} onClick={() => void save()}>
                  保存
                </Button>
                <Button variant="outline" disabled={disabled} onClick={cancel}>
                  取消
                </Button>
              </>
            ) : (
              <Button disabled={busy} onClick={start}>
                编辑
              </Button>
            )}
            {!isNew && (
              <RecordDelete
                kind="production"
                id={String(record.id)}
                label={String(record.document_number || "生产单")}
                redirectTo="/production"
                disabled={editing || exporting || busy}
              />
            )}
          </div>
        </div>
        {failure && <p role="alert">{failure}</p>}
        {message && <p role="status">{message}</p>}
        {uploads > 0 && <p role="status">正在上传图片，请等待完成后保存。</p>}
        <fieldset disabled={disabled} className="min-w-0 space-y-5">
          <section className="space-y-4 rounded border p-4">
            <div className="flex flex-wrap justify-between gap-2">
              <h2 className="text-xl font-semibold">统一生产要求</h2>
              {!editingInstructions && (
                <Button
                  variant="outline"
                  onClick={() => {
                    if (!editing) start();
                    setEditingInstructions(true);
                  }}
                >
                  编辑统一要求
                </Button>
              )}
              <details>
                <summary className="ds-more">⋯ 更多</summary>
                <Button
                  variant="ghost"
                  onClick={() => {
                    if (!editing) start();
                    setConfirmReload(true);
                  }}
                >
                  重新从订单载入统一要求
                </Button>
              </details>
            </div>
            <p className="text-sm text-muted-foreground">
              来源：订单 {order.document_number} ·{" "}
              {shownProfile.source.kind === "order"
                ? "已从订单生产要求继承；本生产单独立保存"
                : "本生产单已保存要求"}
              。修改订单不会自动覆盖已创建生产单。
            </p>
            {editing && (
              <CustomerMarkImport
                key={order.formal_customer_id}
                customerId={order.formal_customer_id}
                value={profile}
                onImport={(patch) => {
                  setDraft((current) => ({
                    ...current,
                    marking_snapshot: {
                      ...normalizeProductionInstructions(
                        current.marking_snapshot,
                      ),
                      ...patch,
                    },
                  }));
                  setEditingInstructions(true);
                  setOverAssigned(null);
                }}
              />
            )}
            {editing && editingInstructions ? (
              <>
                <ProductionInstructionsFields
                  value={profile}
                  onChange={(marking_snapshot) => {
                    setDraft((d) => ({ ...d, marking_snapshot }));
                    setOverAssigned(null);
                  }}
                />
              </>
            ) : (
              <SharedInstructionsSummary value={shownProfile} />
            )}
            {confirmReload && (
              <div role="alertdialog" aria-label="确认重新从订单载入统一要求">
                <p>
                  将使用订单 {order.document_number}{" "}
                  当前保存的统一生产要求，覆盖本生产单的统一生产要求。产品级特殊要求不会改变；点击整单保存后生效。
                </p>
                <Button
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const { data } = await provider.getOne("romiku_orders", {
                        id: order.id,
                      });
                      setDraft((d) => ({
                        ...d,
                        marking_snapshot: copyOrderProductionInstructions(data),
                      }));
                      setConfirmReload(false);
                    } catch {
                      setFailure("无法读取订单默认值。");
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  确认载入草稿
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setConfirmReload(false)}
                >
                  取消载入
                </Button>
              </div>
            )}
          </section>
          {editing && (
            <div>
              {(isNew || safeRollbackEnabled()) && (
                <div className="mb-3">
                  <label htmlFor="production-factory-due-date">工厂交期</label>
                  {!mayEditFactoryDue(safeRollbackEnabled(), isNew) && (
                    <p role="status">
                      已有生产单交期通过独立受控操作保存，不随普通表单保存。
                    </p>
                  )}
                  <div className="flex gap-2">
                    <RomikuDatePicker
                      id="production-factory-due-date"
                      label="工厂交期"
                      readOnly={
                        !mayEditFactoryDue(safeRollbackEnabled(), isNew)
                      }
                      value={productionDueDateInput(draft.factory_due_at)}
                      onChange={(value) =>
                        setDraft((d) => ({ ...d, factory_due_at: value }))
                      }
                    />
                    <Button
                      type="button"
                      variant="outline"
                      disabled={
                        !mayEditFactoryDue(safeRollbackEnabled(), isNew) ||
                        !productionDueDateInput(draft.factory_due_at)
                      }
                      onClick={() =>
                        setDraft((d) => ({ ...d, factory_due_at: null }))
                      }
                    >
                      清空
                    </Button>
                  </div>
                </div>
              )}
              <details>
                <summary>生产单详情</summary>
                <div className="grid gap-3 py-3 md:grid-cols-2">
                  {["document_number", "name", "notes", "anomaly_notes"]
                    .filter((k) => !isNew || k !== "document_number")
                    .map((k) => (
                      <label className="block" key={k}>
                        {
                          (
                            {
                              document_number: "单据编号",
                              name: "生产名称",
                              notes: "生产备注",
                              anomaly_notes: "异常备注",
                            } as Record<string, string>
                          )[k]
                        }
                        <input
                          ref={k === "name" ? nameInput : undefined}
                          className="block w-full rounded border p-2"
                          aria-label={
                            k === "document_number"
                              ? "单据编号"
                              : k === "name"
                                ? "生产名称"
                                : `生产详情 ${k}`
                          }
                          value={draft[k] || ""}
                          onChange={(e) => {
                            const value = e.currentTarget.value;
                            setDraft((d) => ({ ...d, [k]: value }));
                          }}
                        />
                      </label>
                    ))}
                  <label>
                    生产状态
                    <select
                      aria-label="生产状态"
                      className="ml-2 rounded border p-2"
                      value={draft.status || "pending_send"}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, status: e.target.value }))
                      }
                    >
                      {productionStatusChoices.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </details>
            </div>
          )}
          <h2 className="text-xl font-semibold">所有产品</h2>
          <p className="text-sm text-muted-foreground">{BARCODE_NOTE}</p>
          {editing && (
            <BarcodePaste
              items={lines}
              onApply={(values) =>
                setLines((rows) =>
                  rows.map((row) => {
                    const value = values.find((v) => v.id === row.id);
                    return value
                      ? { ...row, barcode_number: value.barcode }
                      : row;
                  }),
                )
              }
            />
          )}
          {editing && lines.some(lineHasBlanks) && (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={filling}
                onClick={() => void fillBlanks()}
              >
                {filling
                  ? "正在从产品库补全…"
                  : "从产品库补全空白的名称、规格、图片"}
              </Button>
              <span className="text-xs text-muted-foreground">
                规格取自订单；名称和图片取自产品库。只补空白，不改已填内容。
              </span>
              {fillMessage && (
                <span role="status" className="text-sm">
                  {fillMessage}
                </span>
              )}
            </div>
          )}
          <div className="romiku-items-scroll w-full min-w-0 overflow-x-auto rounded border">
            <table className="romiku-items-table w-full min-w-[1056px] table-fixed text-left text-sm">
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
                {visible.map((line) => {
                  const packaging = line.packaging_snapshot || {};
                  const allocation = source.data?.find(
                    (i) => i.id === line.source_order_item_id,
                  );
                  const capacity = allocation
                    ? Math.max(
                        0,
                        documentCapacity(allocation, record.id) -
                          visible
                            .filter(
                              (i) =>
                                i.id !== line.id &&
                                i.source_order_item_id ===
                                  line.source_order_item_id,
                            )
                            .reduce((n, i) => n + Number(i.quantity), 0),
                      )
                    : undefined;
                  const input = (
                    key: string,
                    label: string,
                    value: unknown,
                    onChange: (v: string) => void,
                    numeric = false,
                  ) =>
                    editing ? (
                      <input
                        type={numeric ? "number" : "text"}
                        step={numeric ? "any" : undefined}
                        min={
                          numeric
                            ? key === "quantity"
                              ? "0.0001"
                              : "0"
                            : undefined
                        }
                        max={
                          key === "quantity" && draft.status !== "cancelled"
                            ? capacity
                            : undefined
                        }
                        className="block w-full min-w-0 rounded border px-2 py-1"
                        aria-label={`${label} ${line.sku}`}
                        value={value == null ? "" : String(value)}
                        onChange={(e) => onChange(e.target.value)}
                      />
                    ) : (
                      <span>
                        {value == null || value === "" ? "—" : String(value)}
                      </span>
                    );
                  return (
                    <tr key={line.id} className="border-t align-top">
                      <td className="p-3">
                        {line.sku}
                        {editing && allocation && (
                          <AllocationDetails item={allocation} />
                        )}
                      </td>
                      <td className="p-3">
                        {input(
                          "name",
                          "产品名称",
                          line.product_snapshot?.name,
                          (v) =>
                            change(line.id, {
                              product_snapshot: {
                                ...line.product_snapshot,
                                name: v,
                              },
                            }),
                        )}
                      </td>
                      <td className="p-3">
                        <ProductSnapshotImage
                          sku={line.sku}
                          imageUrl={line.product_snapshot?.image_url}
                          sizeClassName="size-12"
                        />
                        {editing && (
                          <details>
                            <summary>图片 URL</summary>
                            {input(
                              "image_url",
                              "产品图片",
                              line.product_snapshot?.image_url,
                              (v) =>
                                change(line.id, {
                                  product_snapshot: {
                                    ...line.product_snapshot,
                                    image_url: v,
                                  },
                                }),
                            )}
                          </details>
                        )}
                      </td>
                      <td className="p-3">
                        {input(
                          "specification",
                          "产品规格",
                          line.product_snapshot?.specification,
                          (v) =>
                            change(line.id, {
                              product_snapshot: {
                                ...line.product_snapshot,
                                specification: v,
                              },
                            }),
                        )}
                        {editing && (
                          <details>
                            <summary>生产备注</summary>
                            <textarea
                              className="w-full min-w-0 resize-y rounded border p-1"
                              aria-label={`生产备注 ${line.sku}`}
                              value={line.production_note_zh || ""}
                              onChange={(e) =>
                                change(line.id, {
                                  production_note_zh: e.target.value,
                                })
                              }
                            />
                          </details>
                        )}
                        {!editing && line.production_note_zh && (
                          <p>{line.production_note_zh}</p>
                        )}
                      </td>
                      <td className="p-3 text-right">
                        {input(
                          "cartons",
                          "箱数",
                          packaging.cartons ?? packaging.carton_qty,
                          (v) =>
                            change(line.id, {
                              packaging_snapshot: { ...packaging, cartons: v },
                            }),
                          true,
                        )}
                      </td>
                      <td className="p-3 text-right">
                        {input(
                          "qty_per_carton",
                          "装箱数",
                          packaging.qty_per_carton,
                          (v) => changePacking(line, { qty_per_carton: v }),
                          true,
                        )}
                      </td>
                      <td className="p-3 text-right">
                        {input(
                          "quantity",
                          "总数量",
                          line.quantity,
                          (v) => changePacking(line, { quantity: v }),
                          true,
                        )}
                        {editing &&
                          Number(packaging.cartons) > 0 &&
                          Number(packaging.qty_per_carton) > 0 &&
                          Number(packaging.cartons) *
                            Number(packaging.qty_per_carton) !==
                            Number(line.quantity) && (
                            <p className="max-w-36 text-xs text-amber-800">
                              总数量与箱数 ×
                              装箱数不一致；仍可按本次生产数量保存。
                            </p>
                          )}
                      </td>
                      <td className="p-3">
                        {editing ? (
                          <ProductionBarcode
                            line={line}
                            onChange={(barcode_number) =>
                              change(line.id, { barcode_number })
                            }
                          />
                        ) : (
                          <span className="font-mono">
                            {line.barcode_number || "—"}
                          </span>
                        )}
                      </td>
                      <td className="p-3">
                        <details key={editing ? "edit" : "view"}>
                          <summary className="ds-more">⋯ 更多</summary>
                          <Button
                            className="h-auto w-full whitespace-normal break-all p-1"
                            variant="outline"
                            onClick={() =>
                              setSpecial((s) =>
                                s === String(line.id) ? null : String(line.id),
                              )
                            }
                          >
                            其他特殊要求 {line.sku}
                          </Button>
                        </details>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {visible
            .filter((i) => String(i.id) === special)
            .map((line) => (
              <section key={line.id} className="rounded border p-4 space-y-3">
                <h3>{line.sku} · 特殊要求</h3>
                <p className="text-xs text-muted-foreground">
                  {ITEM_XLSX_WARNING}。
                </p>
                {editing ? (
                  <ItemOverrideFields
                    value={line.marking_override}
                    onChange={(marking_override) =>
                      change(line.id, { marking_override })
                    }
                  />
                ) : (
                  <>
                    <ResolvedItemInstructions
                      common={shownProfile}
                      override={line.marking_override}
                    />
                    <Button onClick={start}>编辑整张生产单</Button>
                  </>
                )}
              </section>
            ))}
          {editing && (
            <label className="block">
              从所属订单添加产品
              <select
                aria-label="从所属订单添加产品"
                className="ml-2 rounded border p-2"
                value=""
                disabled={!source.data}
                onChange={(e) => {
                  const s = source.data?.find(
                    (i) => String(i.id) === e.target.value,
                  );
                  if (s && s.unallocated_quantity > 0)
                    setLines((rows) => [
                      ...rows,
                      {
                        id: crypto.randomUUID(),
                        isNew: true,
                        source_order_item_id: s.id,
                        sku: s.sku,
                        quantity: Math.max(0, s.unallocated_quantity),
                        product_snapshot: structuredClone(
                          s.product_snapshot || {},
                        ),
                        packaging_snapshot: structuredClone(
                          s.packing_snapshot || {},
                        ),
                        marking_override: { mode: "inherit" },
                      },
                    ]);
                }}
              >
                <option value="">选择产品</option>
                {source.data
                  ?.filter(
                    (i) => !lines.some((l) => l.source_order_item_id === i.id),
                  )
                  .map((i) => (
                    <option
                      key={i.id}
                      value={i.id}
                      disabled={i.unallocated_quantity <= 0}
                    >
                      {i.sku} · {i.product_snapshot?.name} · 剩余{" "}
                      {Math.max(0, i.unallocated_quantity)}
                      {i.unallocated_quantity <= 0 ? "（已全部安排）" : ""}
                    </option>
                  ))}
              </select>
              {source.error && (
                <span role="alert">无法加载订单产品，请稍后重试。</span>
              )}
            </label>
          )}
          {overAssigned && (
            <AllocationBlocker
              message={overAssigned.message}
              issues={overAssigned.issues}
            />
          )}
        </fieldset>
        {!isNew && onExport && (
          <Button
            variant="outline"
            disabled={editing || exporting || disabled}
            onClick={onExport}
          >
            {exporting ? "正在导出生产单…" : "导出 Production XLSX"}
          </Button>
        )}
      </section>
    </InstructionUploadContext.Provider>
  );
}
