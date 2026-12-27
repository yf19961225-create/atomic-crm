import { AtomicSaveRecovery } from "../commercial/AtomicSaveRecovery";
import {
  readDocumentSnapshot,
  saveDocumentAtomically,
  resolveDocumentSave,
  pendingDocumentIntent,
} from "../commercial/atomicDocumentSave";
import { ProductionOrderGroups } from "./ProductionOrderGroups";
import { packingContactSnapshot } from "../packing/packingExportSnapshot";
import { useAppDraft } from "../updates/drafts";
import { StatusHistoryPanel } from "../shared/StatusHistoryPanel";
import { BulkActions } from "../shared/BulkActions";
import { usePageSelection } from "../shared/usePageSelection";
import { statusOptions } from "../shared/workflowStatus";
import { ProductionWorkbench } from "./ProductionWorkbench";
import { productionDueDateLabel } from "./productionDueDate";
import { readProductionItems } from "./productionWorkflow";
import { savedBuyerName } from "./productionWorkspace";
import { RecordDelete } from "../shared/RecordDelete";
import { useModuleSearch, useRetainedRows } from "../search/useBusinessSearch";
import { SearchInput } from "../search/SearchInput";
import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { useDataProvider, useGetList, useGetOne, type RaRecord } from "ra-core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  WorkflowFields,
  type Field,
  type Values,
} from "../outbound/WorkflowFields";
import { errorMessage } from "../outbound/RelatedRecords";
import { readRelated } from "../outbound/workflow";
import { fulfillmentConfig, type FulfillmentKind } from "./fulfillmentShared";
import { PackingItemsGrid } from "../packing/PackingItemsGrid";
import { PackingExportDetails } from "../packing/PackingExportDetails";
import { normalizePackingExportModel } from "../packing/packingExportModel";
import { productionStatusChoices } from "../commercialLabels";
import { InlineStatusSelect } from "../shared/InlineStatusSelect";
import { PackingSummaryBar } from "../packing/PackingSummaryBar";
import { normalizeProductionExportModel } from "./productionExportModel";
import { hydrateProductionMarkingImages } from "../marking/markingAssets";
import productionTemplateUrl from "@/assets/production-templates/ROMIKU生产单模板.xlsx?url";
import packingTemplateUrl from "@/assets/packing-templates/ROMIKU_装箱单_模板.xlsx?url";

function download(data: BlobPart, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

const localDateTimeLabel = (value: unknown) => {
  if (!value) return "—";
  const date = new Date(String(value));
  if (!Number.isFinite(date.getTime())) return "—";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(date)
    .replaceAll("/", "-");
};

export function FulfillmentList({ kind }: { kind: FulfillmentKind }) {
  return kind === "production" ? (
    <ProductionOrderGroups />
  ) : (
    <FlatFulfillmentList kind={kind} />
  );
}
function FlatFulfillmentList({ kind }: { kind: FulfillmentKind }) {
  const provider = useDataProvider();
  const config = fulfillmentConfig[kind],
    [params] = useSearchParams();
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [committedSearch, setCommittedSearch] = useState("");
  const [status, setStatus] = useState("");
  const orderId = params.get("order");
  const searchResult = useModuleSearch(
    kind,
    config.resource,
    committedSearch,
    page,
    {
      ...(orderId ? { order_id: orderId } : {}),
      ...(status ? { status } : {}),
    },
  );
  const ordinary = useGetList(
    config.resource,
    {
      pagination: { page, perPage: 25 },
      sort: { field: "created_at", order: "DESC" },
      filter: {
        ...(orderId ? { order_id: orderId } : {}),
        ...(status ? { status } : {}),
      },
    },
    { enabled: !committedSearch },
  );
  const rawQuery = searchResult.active
    ? { ...searchResult, total: searchResult.group?.total_count }
    : ordinary;
  const query = { ...rawQuery, data: useRetainedRows(rawQuery.data) };
  const parentIds = [
    ...new Set((query.data || []).map((r) => r.order_id).filter(Boolean)),
  ];
  const parents = useQuery({
    queryKey: ["production-list-orders", parentIds],
    queryFn: () => provider.getMany("romiku_orders", { ids: parentIds }),
    enabled: parentIds.length > 0,
  });
  const filteredOrder = useGetOne(
    "romiku_orders",
    { id: orderId || "" },
    { enabled: !!orderId },
  );
  const selection = usePageSelection(
    query.data || [],
    JSON.stringify([kind, page, committedSearch, status, orderId]),
    page,
    query.total,
    query.isPending || !!query.error,
    setPage,
  );
  return (
    <section className="ds-page space-y-4">
      <div className="ds-page-heading flex flex-wrap justify-between">
        <h1 className="text-3xl font-semibold">{config.plural}</h1>
        <Button asChild>
          <Link
            to={`${config.path}/new${orderId ? `?order=${encodeURIComponent(orderId)}` : ""}`}
          >
            新建{config.label}
          </Link>
        </Button>
      </div>
      <div data-document-read-control className="ds-list-toolbar flex gap-3">
        <SearchInput
          label={`搜索${config.plural}`}
          value={searchInput}
          onChange={setSearchInput}
          onSubmit={(next) => {
            if (next === committedSearch && page === 1) void query.refetch();
            setCommittedSearch(next);
            setPage(1);
          }}
          onClear={() => {
            setSearchInput("");
            setCommittedSearch("");
            setPage(1);
          }}
          busy={query.isFetching}
        />
        <label>
          状态{" "}
          <select
            className="rounded border p-2"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">全部状态</option>
            {statusOptions(kind).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <BulkActions
        kind={kind}
        ids={selection.ids}
        onDone={selection.clear}
        disabled={query.isPending || !!query.error}
      />
      {orderId && (
        <p>
          订单：{" "}
          <Link className="underline" to={`/orders/${orderId}`}>
            {filteredOrder.data?.document_number || "正在加载订单…"}
          </Link>{" "}
          ·{" "}
          <Link className="underline" to={config.path}>
            全部记录
          </Link>
        </p>
      )}
      {query.isPending && !query.data.length && <p>正在加载{config.plural}…</p>}
      {query.isFetching && !!query.data.length && <p role="status">搜索中…</p>}
      {query.error && (
        <p role="alert">
          {committedSearch ? "搜索失败。" : "无法加载记录。"}{" "}
          <Button data-document-read-control onClick={() => query.refetch()}>
            重试
          </Button>
        </p>
      )}
      <div className="ds-table-scroll overflow-auto rounded border">
        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              <th className="p-3">{selection.header}</th>
              {[
                ...(kind === "production"
                  ? ["订单编号", "客户", "生产单编号"]
                  : ["单据", "订单"]),
                ...(kind === "production"
                  ? ["状态", "工厂交期", "生成时间"]
                  : ["状态", "批次", "装箱日期", "唛头"]),
              ].map((title) => (
                <th className="p-3" key={title}>
                  {title}
                </th>
              ))}
              <th className="p-3">操作</th>
            </tr>
          </thead>
          <tbody>
            {query.data?.map((record) => (
              <tr key={record.id} className="border-t">
                <td className="p-3">{selection.checkbox(record)}</td>
                {kind === "production" && (
                  <>
                    <td className="p-3">
                      <Link
                        className="underline font-medium"
                        to={`/orders/${record.order_id}`}
                      >
                        {parents.data?.data.find(
                          (o) => o.id === record.order_id,
                        )?.document_number ||
                          (parents.error ? "订单无法读取" : "正在加载订单…")}
                      </Link>
                    </td>
                    <td className="p-3">
                      {savedBuyerName(
                        parents.data?.data.find(
                          (o) => o.id === record.order_id,
                        ),
                      )}
                    </td>
                  </>
                )}
                <td className="p-3">
                  <Link
                    className="underline"
                    to={`${config.path}/${record.id}`}
                  >
                    {record.document_number || "未编号单据"}
                  </Link>
                </td>
                {kind !== "production" && (
                  <td className="p-3">
                    {record.order_id ? (
                      <Link
                        className="underline"
                        to={`/orders/${record.order_id}`}
                      >
                        {parents.data?.data.find(
                          (o) => o.id === record.order_id,
                        )?.document_number || "正在加载订单…"}
                      </Link>
                    ) : (
                      "独立装箱单"
                    )}
                  </td>
                )}
                {(kind === "production"
                  ? [
                      <InlineStatusSelect
                        resource={config.resource}
                        recordId={String(record.id)}
                        recordLabel={String(record.document_number || "生产单")}
                        status={String(record.status || "pending_send")}
                        choices={productionStatusChoices.map(
                          ({ id, label }) => ({
                            value: id,
                            label,
                          }),
                        )}
                        label="生产状态"
                      />,
                      productionDueDateLabel(record.factory_due_at),
                      localDateTimeLabel(record.created_at),
                    ]
                  : [
                      <InlineStatusSelect
                        resource={config.resource}
                        recordId={String(record.id)}
                        recordLabel={record.document_number || "装箱单"}
                        status={String(record.status || "draft")}
                        choices={statusOptions("packing")}
                      />,
                      record.batch_label,
                      record.packing_at,
                      record.shipping_mark,
                    ]
                ).map((value, i) => (
                  <td className="p-3" key={i}>
                    {value || "—"}
                  </td>
                ))}
                {(kind === "packing" || kind === "production") && (
                  <td className="p-3">
                    <RecordDelete
                      kind={kind}
                      id={String(record.id)}
                      label={String(
                        record.document_number || record.name || record.id,
                      )}
                      onDeleted={() => {
                        selection.clear();
                        if (query.data?.length === 1 && page > 1)
                          setPage(page - 1);
                      }}
                    />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {query.data?.length === 0 && <p className="p-6">未找到记录。</p>}
      </div>
      <div className="ds-pagination flex gap-3">
        <Button
          disabled={page === 1}
          data-document-read-control
          onClick={() => setPage(page - 1)}
        >
          上一页
        </Button>
        <span>
          第 {page} 页{query.total !== undefined && ` · 共 ${query.total} 条`}
        </span>
        <Button
          disabled={
            query.total !== undefined
              ? page * 25 >= query.total
              : (query.data?.length || 0) < 25
          }
          data-document-read-control
          onClick={() => setPage(page + 1)}
        >
          下一页
        </Button>
      </div>
    </section>
  );
}
export function FulfillmentDetail({ kind }: { kind: FulfillmentKind }) {
  const { id = "" } = useParams(),
    config = fulfillmentConfig[kind];
  const provider = useDataProvider();
  const query = useQuery({
    queryKey: ["fulfillment-document", kind, id],
    queryFn: async () =>
      kind === "packing"
        ? readDocumentSnapshot(provider, "packing", id)
        : {
            header: (await provider.getOne(config.resource, { id })).data,
            items: undefined,
          },
  });
  if (query.isPending) return <p>正在加载{config.label}…</p>;
  if (query.error || !query.data)
    return (
      <p role="alert">
        无法加载{config.label}。{" "}
        <Button data-document-read-control onClick={() => query.refetch()}>
          重试
        </Button>
      </p>
    );
  return (
    <FulfillmentEditor
      key={`${kind}:${id}`}
      kind={kind}
      record={query.data.header}
      packingItems={query.data.items}
      onSaved={query.refetch}
    />
  );
}
const productionFields: Field[] = [
  { key: "document_number", label: "单据编号", required: true },
  { key: "name", label: "生产名称" },
  {
    key: "status",
    label: "生产状态",
    required: true,
    choices: productionStatusChoices,
  },
  { key: "factory_due_at", label: "工厂交期" },
  { key: "anomaly_notes", label: "异常备注", type: "textarea" },
  { key: "notes", label: "生产备注", type: "textarea" },
];
const packingFields: Field[] = [
  { key: "name", label: "装箱名称" },
  { key: "batch_label", label: "批次" },
  { key: "packing_at", label: "装箱日期", required: true },
  { key: "shipping_mark", label: "装箱单唛头" },
  { key: "notes", label: "装箱备注", type: "textarea" },
];
function headerSnapshot(kind: FulfillmentKind, values: Values) {
  const fields = kind === "production" ? productionFields : packingFields;
  const contactKeys = [
    "company_name",
    "address",
    "tel_whatsapp",
    "website",
    "email",
  ];
  return JSON.stringify([
    ...fields.map(({ key }) => String(values[key] ?? "")),
    ...(kind === "packing"
      ? ["seller_snapshot", "buyer_snapshot"].map((party) => {
          const contact = packingContactSnapshot(values[party]);
          return contactKeys.map((key) => contact[key as keyof typeof contact]);
        })
      : []),
  ]);
}

function FulfillmentEditor({
  kind,
  record,
  packingItems,
  onSaved,
}: {
  kind: FulfillmentKind;
  record: RaRecord;
  packingItems?: RaRecord[];
  onSaved: () => Promise<unknown>;
}) {
  const cache = useQueryClient();
  const provider = useDataProvider(),
    config = fulfillmentConfig[kind];
  const [values, setValues] = useState<Values>(record),
    [busy, setBusy] = useState(false),
    [exporting, setExporting] = useState(false),
    [failure, setFailure] = useState(""),
    [saved, setSaved] = useState(false);
  const [baseline, setBaseline] = useState(() => headerSnapshot(kind, record));
  const hasUnsavedChanges = headerSnapshot(kind, values) !== baseline;
  const incoming = useRef(record);
  const submittedHeader = useRef<string | null>(null);
  useEffect(() => {
    if (incoming.current === record) return;
    incoming.current = record;
    if (!hasUnsavedChanges) {
      setValues(record);
      setBaseline(headerSnapshot(kind, record));
    }
  }, [record, kind, hasUnsavedChanges]);
  const productionItems = useQuery({
    enabled: kind === "production",
    queryKey: ["fulfillment-items", kind, record.id],
    queryFn: () => readProductionItems(provider, String(record.id)),
  });
  const items =
    kind === "packing"
      ? { data: packingItems, error: null, isPending: false, refetch: onSaved }
      : productionItems;
  const parent = useGetOne(
    "romiku_orders",
    { id: record.order_id },
    { enabled: kind === "production" },
  );
  useAppDraft(hasUnsavedChanges);
  const fields = kind === "production" ? productionFields : packingFields;
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFailure("");
    setSaved(false);
    try {
      const data = Object.fromEntries([
        ...fields.map(({ key }) => [key, values[key] || null]),
        ...(kind === "packing"
          ? [
              ["seller_snapshot", values.seller_snapshot || {}],
              ["buyer_snapshot", values.buyer_snapshot || {}],
            ]
          : []),
      ]);
      const dateKey = kind === "production" ? "factory_due_at" : "packing_at";
      if (data[dateKey]) {
        const date = new Date(String(data[dateKey]));
        if (!Number.isFinite(date.getTime()))
          throw new Error("请输入有效日期。");
        data[dateKey] = date.toISOString();
      }
      if (kind === "production") delete data.factory_due_at;
      submittedHeader.current ??= headerSnapshot(kind, values);
      const result =
        kind === "packing"
          ? {
              data: (
                await saveDocumentAtomically(provider, {
                  kind: "packing",
                  documentId: String(record.id),
                  expectedRevision: Number(values.revision),
                  header: data,
                  items: null,
                })
              ).header,
            }
          : await provider.update(config.resource, {
              id: record.id,
              data,
              previousData: record,
            });
      submittedHeader.current = null;
      setValues(result.data);
      setBaseline(headerSnapshot(kind, result.data));
      await onSaved();
      await cache.invalidateQueries();
      setSaved(true);
    } catch (cause) {
      if (
        kind === "packing" &&
        !(await pendingDocumentIntent(
          provider,
          "packing",
          String(record.id),
        ).catch(() => true))
      )
        submittedHeader.current = null;
      setFailure(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  async function exportProductionXlsx() {
    if (kind !== "production") return;
    setExporting(true);
    setFailure("");
    try {
      const [saved, savedItems, template] = await Promise.all([
        provider.getOne("romiku_production_orders", { id: record.id }),
        readRelated(provider, "romiku_production_items", {
          production_order_id: record.id,
        }),
        fetch(productionTemplateUrl).then((response) => {
          if (!response.ok) throw new Error("无法加载生产单 XLSX 模板。");
          return response.arrayBuffer();
        }),
      ]);
      const model = await hydrateProductionMarkingImages(
        normalizeProductionExportModel(saved.data, savedItems),
      );
      const { renderProductionXlsx } = await import("./productionXlsxRenderer");
      const xlsx = await renderProductionXlsx(model, template, {
        confirmMissing: (message) => window.confirm(message),
      });
      download(
        xlsx,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        `${model.document.number || "PRODUCTION"}.xlsx`,
      );
    } catch (cause) {
      setFailure(errorMessage(cause));
    } finally {
      setExporting(false);
    }
  }
  async function exportPackingXlsx() {
    if (kind !== "packing" || !items.data) return;
    setExporting(true);
    setFailure("");
    try {
      const template = await fetch(packingTemplateUrl).then((response) => {
        if (!response.ok) throw new Error("无法加载装箱单 XLSX 模板。");
        return response.arrayBuffer();
      });
      const model = normalizePackingExportModel(record, items.data);
      const { renderPackingXlsx } = await import(
        "../packing/packingXlsxRenderer"
      );
      const xlsx = await renderPackingXlsx(model, template, {
        confirmMissing: (message) => window.confirm(message),
      });
      download(
        xlsx,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        `${model.document.number || "PACKING-LIST"}.xlsx`,
      );
    } catch (cause) {
      setFailure(errorMessage(cause));
    } finally {
      setExporting(false);
    }
  }
  if (kind === "production") {
    if (items.isPending || parent.isPending) return <p>正在加载生产工作台…</p>;
    if (items.error || parent.error || !parent.data || !items.data)
      return (
        <p role="alert">
          无法载入生产工作台。
          <Button
            onClick={() => {
              void items.refetch();
              void parent.refetch();
            }}
          >
            重试
          </Button>
        </p>
      );
    return (
      <>
        <ProductionWorkbench
          record={record}
          items={items.data}
          order={parent.data}
          onSaved={async () => {
            await items.refetch();
            await onSaved();
          }}
          onExport={() => void exportProductionXlsx()}
          exporting={exporting}
        />
        <StatusHistoryPanel
          resourceType="production"
          resourceId={String(record.id)}
        />
        {failure && <p role="alert">{failure}</p>}
      </>
    );
  }
  return (
    <section className="ds-detail-page ds-page w-full min-w-0 space-y-5">
      {kind === "packing" && (
        <AtomicSaveRecovery kind="packing" documentId={String(record.id)} />
      )}
      <Link className="text-sm underline" to={config.path}>
        ← 返回{config.plural}
      </Link>
      <PackingSummaryBar
        record={record}
        items={items.data}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={!items.data || exporting}
              onClick={exportPackingXlsx}
            >
              导出 Packing XLSX
            </Button>
            <RecordDelete
              kind={kind}
              id={String(record.id)}
              label={String(record.document_number || config.label)}
              redirectTo={config.path}
              disabled={busy || exporting}
            />
          </>
        }
      />
      <details>
        <summary className="cursor-pointer">{config.label}详情</summary>
        <form className="space-y-4 py-4" onSubmit={save}>
          <fieldset disabled={busy} className="space-y-4">
            <WorkflowFields
              fields={fields}
              values={values}
              onChange={setValues}
            />
            <Button type="submit">保存{config.label}</Button>
          </fieldset>
        </form>
      </details>
      {failure && (
        <div>
          <p role="alert">{failure}</p>
          {kind === "packing" && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const result = await resolveDocumentSave(
                    provider,
                    "packing",
                    String(record.id),
                  );
                  if (result) {
                    setValues(
                      submittedHeader.current === headerSnapshot(kind, values)
                        ? result.header
                        : { ...values, revision: result.revision },
                    );
                    submittedHeader.current = null;
                    setBaseline(headerSnapshot(kind, result.header));
                    setFailure("");
                    await onSaved();
                  } else
                    setFailure(
                      "尚未查询到原保存结果，草稿已保留。请稍后再查询。",
                    );
                } catch (cause) {
                  setFailure(errorMessage(cause));
                } finally {
                  setBusy(false);
                }
              }}
            >
              查询原保存结果
            </Button>
          )}
        </div>
      )}
      {saved && <p role="status">{config.label}已保存。</p>}
      {kind === "packing" && (
        <div className="flex flex-wrap gap-2">
          <PackingExportDetails
            values={values}
            editable={!busy && !exporting}
            onChange={setValues}
          />
        </div>
      )}
      {items.error ? (
        <p role="alert">
          无法加载产品项。{" "}
          <Button data-document-read-control onClick={() => items.refetch()}>
            重试
          </Button>
        </p>
      ) : items.isPending || !items.data ? (
        <p>正在加载产品项…</p>
      ) : (
        <PackingItemsGrid
          parent={record}
          items={items.data}
          onSaved={items.refetch}
        />
      )}
      <StatusHistoryPanel
        resourceType="packing"
        resourceId={String(record.id)}
      />
    </section>
  );
}
