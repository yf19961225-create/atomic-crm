import { useIsMobile } from "@/hooks/use-mobile";
import {
  useDocumentBackLink,
  useDocumentListPosition,
} from "../commercial/useDocumentListPosition";
import { QuoteInquirySource } from "../inquiries/InquiryQuoteLinks";
import { ProductLanguageSelector } from "../commercial/ProductLanguageSelector";
import { documentLanguage } from "../commercial/productLanguage";
import { AtomicSaveRecovery } from "../commercial/AtomicSaveRecovery";
import {
  saveDocumentAtomically,
  resolveDocumentSave,
  type DocumentSnapshot,
  getDocumentCreationId,
  finishDocumentCreation,
} from "../commercial/atomicDocumentSave";
import { InlineOrderDeliveryDate } from "./InlineOrderDeliveryDate";
import {
  documentTitle,
  documentXlsxFilename,
} from "../commercial/documentIdentity";
import { editableSignature } from "../updates/editableSnapshot";
import { useAppDraft } from "../updates/drafts";
import { StatusHistoryPanel } from "../shared/StatusHistoryPanel";
import { BulkActions } from "../shared/BulkActions";
import { usePageSelection } from "../shared/usePageSelection";
import { statusOptions, statusLabel } from "../shared/workflowStatus";
import { OrderProductionPanel } from "../production/OrderProductionPanel";
import { OrderCustomerArchive } from "../customers/OrderCustomerArchive";
import { RecordDelete } from "../shared/RecordDelete";
import { useModuleSearch, useRetainedRows } from "../search/useBusinessSearch";
import { SearchInput } from "../search/SearchInput";
import { useListParams } from "../shared/useListParams";
import { SortHeader } from "../shared/SortHeader";
import { formatMoney } from "../shared/displayFormat";
import { useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useDataProvider, useGetList, useGetOne, type RaRecord } from "ra-core";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  WorkflowFields,
  type Field,
  type Values,
} from "../outbound/WorkflowFields";
import { errorMessage } from "../outbound/RelatedRecords";
import { CommercialLineItemsTable } from "../commercial/CommercialLineItemsTable";
import { DepositBalanceSummary } from "../commercial/DepositBalanceSummary";
import {
  useDocumentPrefetch,
  useParallelDocumentSnapshot,
} from "../commercial/documentPrefetch";
import { DocumentFinancialSummary } from "../commercial/DocumentFinancialSummary";
import { DocumentHeaderSummary } from "../commercial/DocumentHeaderSummary";
import { FormalCustomerSelector } from "../commercial/FormalCustomerSelector";
import type { CommercialItem } from "../commercial/commercialLineItems";
import {
  useDocumentEditSession,
  useUnsavedDocumentGuard,
} from "../commercial/useDocumentEditSession";
import { quoteTotals } from "../quotes/quoteWorkflow";
import { OrderPayments } from "../payments/OrderPayments";
import { DocumentConversion } from "./DocumentConversion";
import { OrderFlowChain, OrderSummaryBar } from "./OrderOverview";
import { PiFlowChain, PiSummaryBar } from "../pi/PiOverview";
import {
  createDocument,
  documentConfig,
  documentHeaderWrite,
  type DocumentKind,
} from "./documentWorkflow";
import { InlineStatusSelect } from "../shared/InlineStatusSelect";
import { OrderProductionInstructions } from "../marking/OrderProductionInstructions";
import { OrderExportDetails } from "./OrderExportDetails";
import { PiExportDetails } from "./PiExportDetails";
import {
  missingCustomerCodePositions,
  normalizeOrderExportModel,
} from "./orderExportModel";
import {
  orderCustomerCodeVisible,
  orderExportSnapshot,
  withOrderExportSnapshot,
} from "./orderExportSnapshot";
import { normalizePiExportModel } from "./piExportModel";
import orderTemplateUrl from "@/assets/order-templates/ROMIKU_订单_模板.xlsx?url";
import piTemplateUrl from "@/assets/pi-templates/ROMIKU_PI_模板.xlsx?url";

function download(data: BlobPart, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function DocumentSources({
  record,
  detail = false,
}: {
  record: RaRecord;
  detail?: boolean;
}) {
  const links = [
    [record.source_quote_id, "/quotes/", "报价单"],
    [record.source_pi_id, "/pi/", "PI"],
    [record.outbound_company_id, "/outbound-development?record=", "主动开发"],
    [record.formal_customer_id, "/formal-customers?record=", "正式客户"],
  ].filter(([id]) => id);
  return (
    <div className="flex flex-wrap gap-3 text-sm">
      {record.source_website_inquiry_id &&
        (detail ? (
          <QuoteInquirySource
            inquiryId={String(record.source_website_inquiry_id)}
          />
        ) : (
          <span className="text-muted-foreground">历史来源</span>
        ))}
      {links.map(([id, path, label]) => (
        <Link
          key={label}
          className="underline"
          to={`${path}${encodeURIComponent(id)}`}
        >
          {label}
        </Link>
      ))}
      {!links.length && !record.source_website_inquiry_id && (
        <span>直接创建</span>
      )}
    </div>
  );
}
function OrderRemaining({ record }: { record: RaRecord }) {
  const remaining = Number(record.remaining_amount);
  if (
    record.status !== "voided" &&
    Number.isFinite(remaining) &&
    remaining <= 0
  )
    return (
      <span className="rounded border px-1.5 text-xs text-muted-foreground">
        已结清
      </span>
    );
  return (
    <>
      <span className="font-semibold tabular-nums text-[#b8480f]">
        {formatMoney(record.currency, record.remaining_amount)}
      </span>
      {record.status === "completed" && (
        <span className="block text-xs text-[#a15c00]">已完成但未结清</span>
      )}
    </>
  );
}
export function DocumentList({ kind }: { kind: DocumentKind }) {
  const config = documentConfig[kind];
  const prefetch = useDocumentPrefetch(kind, config.resource);
  const list = useListParams({ field: "created_at", order: "DESC" });
  const { page, status, sort, setPage } = list;
  const committedSearch = list.search;
  const showArchived = list.archived;
  const [searchInput, setSearchInput] = useState(committedSearch);
  const searchResult = useModuleSearch(
    kind,
    config.totals,
    committedSearch,
    page,
    status ? { status } : {},
  );
  const ordinary = useGetList(
    config.totals,
    {
      pagination: { page, perPage: 25 },
      sort,
      filter: {
        ...(status ? { status } : {}),
        ...(kind === "order" && !showArchived
          ? { "archived_at@is": null }
          : {}),
      },
    },
    { enabled: !committedSearch },
  );
  const data = useRetainedRows(
    searchResult.active ? searchResult.data : ordinary.data,
  );
  const total = searchResult.active
    ? searchResult.group?.total_count
    : ordinary.total;
  const isPending = searchResult.active
    ? searchResult.isPending
    : ordinary.isPending;
  const isFetching = searchResult.active
    ? searchResult.isFetching
    : ordinary.isFetching;
  const error = searchResult.active ? searchResult.error : ordinary.error;
  const refetch = searchResult.active ? searchResult.refetch : ordinary.refetch;
  const listPosition = useDocumentListPosition(!isPending && !!data.length);
  const selection = usePageSelection(
    data,
    JSON.stringify([kind, page, committedSearch, status, showArchived]),
    page,
    total,
    isPending || !!error,
    setPage,
  );
  return (
    <section
      className={
        kind === "order"
          ? "ds-order-list ds-page space-y-4"
          : "ds-pi-list ds-page space-y-4"
      }
    >
      <div className="ds-page-heading flex items-center justify-between">
        <h1 className="text-3xl font-semibold">{config.plural}</h1>
        <Button asChild>
          <Link to={`${config.path}/new`}>新建{config.label}</Link>
        </Button>
      </div>
      {kind === "pi" && (
        <p className="text-muted-foreground">
          独立保存采购方、产品和商务快照，并保留来源历史。
        </p>
      )}
      <div
        data-document-read-control
        className="ds-list-toolbar flex flex-wrap items-end gap-4"
      >
        <SearchInput
          label={`搜索${config.plural}`}
          value={searchInput}
          onChange={setSearchInput}
          autoSubmitMs={kind === "order" ? 500 : undefined}
          onSubmit={(next) => {
            if (next === committedSearch && page === 1) void refetch();
            list.setSearch(next);
          }}
          onClear={() => {
            setSearchInput("");
            list.setSearch("");
          }}
          busy={isFetching}
        />
        <label>
          状态{" "}
          <select
            className="rounded border p-2"
            value={status}
            onChange={(event) => list.setStatus(event.target.value)}
          >
            <option value="">全部状态</option>
            {[...config.statuses, ...(kind === "order" ? ["voided"] : [])].map(
              (status) => (
                <option value={status} key={status}>
                  {statusLabel(kind, status)}
                </option>
              ),
            )}
          </select>
        </label>
        {kind === "order" && (
          <label className="flex items-center gap-2 self-center text-muted-foreground">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => list.setArchived(e.target.checked)}
            />
            显示已归档
          </label>
        )}
      </div>
      <BulkActions
        kind={kind}
        ids={selection.ids}
        onDone={selection.clear}
        disabled={isPending || !!error}
      />
      {isPending && !data.length && <p>正在加载{config.plural}…</p>}
      {isFetching && !!data.length && <p role="status">搜索中…</p>}
      {error && (
        <p role="alert">
          {committedSearch ? "搜索失败。" : `无法加载${config.plural}。`}{" "}
          <Button data-document-read-control onClick={() => refetch()}>
            重试
          </Button>
        </p>
      )}
      <div className="ds-data-table overflow-auto rounded border">
        <table className="ds-mobile-cards w-full text-left text-sm">
          <thead className="bg-muted">
            <tr>
              <th className="p-3">{selection.header}</th>
              {(
                [
                  [config.label, "document_number"],
                  ["采购方", ""],
                  ...(kind === "order"
                    ? [
                        ["状态", "status"],
                        ["交期", "expected_delivery_at"],
                        ["订单日期", "document_date"],
                      ]
                    : [
                        ["来源", ""],
                        ["状态", "status"],
                        ["日期", "document_date"],
                      ]),
                  ["合计", "total"],
                  ...(kind === "order" ? [["待收款", "remaining_amount"]] : []),
                ] as [string, string][]
              ).map(([label, field]) => (
                <th
                  className={`whitespace-nowrap p-3 ${["total", "remaining_amount"].includes(field) ? "text-right" : ""}`}
                  key={label}
                >
                  <SortHeader
                    field={field}
                    label={label}
                    sort={sort}
                    onSort={list.toggleSort}
                    disabled={!field || !!committedSearch}
                  />
                </th>
              ))}
              <th className="p-3">操作</th>
            </tr>
          </thead>
          <tbody>
            {data.map((record) => (
              <tr className="border-t" key={record.id}>
                <td className="p-3" data-select>
                  {selection.checkbox(record)}
                </td>
                <td className="p-3" data-primary>
                  <Link
                    className="underline"
                    to={`${config.path}/${record.id}`}
                    {...listPosition}
                    onPointerEnter={() => prefetch(record.id)}
                    onFocus={() => prefetch(record.id)}
                  >
                    {documentTitle(record)}
                  </Link>
                  {record.archived_at && (
                    <span className="ml-2 text-muted-foreground">已归档</span>
                  )}
                </td>
                <td className="p-3" data-label="采购方">
                  {record.counterparty_snapshot?.name}
                </td>
                {kind !== "order" && (
                  <td className="p-3" data-label="来源">
                    <DocumentSources record={record} />
                  </td>
                )}
                <td className="p-3" data-label="状态">
                  {record.status === "voided" ? (
                    <span>已作废</span>
                  ) : (
                    <InlineStatusSelect
                      resource={config.resource}
                      recordId={String(record.id)}
                      status={String(record.status || config.statuses[0] || "")}
                      choices={config.statuses.map((value) => ({
                        value,
                        label: statusLabel(kind, value),
                      }))}
                      label={`${config.label}状态`}
                      recordLabel={record.document_number || config.label}
                    />
                  )}
                </td>
                {kind === "order" && (
                  <td className="p-3 whitespace-nowrap" data-label="交期">
                    <InlineOrderDeliveryDate record={record} />
                  </td>
                )}
                <td
                  className="p-3 whitespace-nowrap tabular-nums"
                  data-label="日期"
                >
                  {record.document_date}
                </td>
                <td
                  className="p-3 text-right whitespace-nowrap tabular-nums"
                  data-label="合计"
                >
                  {formatMoney(record.currency, record.total)}
                </td>
                {kind === "order" && (
                  <td
                    className="p-3 text-right whitespace-nowrap"
                    data-label="待收款"
                  >
                    <OrderRemaining record={record} />
                  </td>
                )}
                <td className="p-3">
                  <RecordDelete
                    kind={kind}
                    id={String(record.id)}
                    label={String(
                      record.document_number || record.name || "未编号单据",
                    )}
                    onDeleted={() => {
                      selection.clear();
                      if (kind !== "order" && data.length === 1 && page > 1)
                        setPage(page - 1);
                    }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!isPending && !error && !data.length && (
          <p className="p-6 text-center">未找到{config.plural}。</p>
        )}
      </div>
      <div className="ds-pagination flex items-center gap-3">
        <Button
          variant="outline"
          disabled={page === 1}
          data-document-read-control
          onClick={() => setPage(page - 1)}
        >
          上一页
        </Button>
        <span>
          第 {page} 页{total !== undefined && ` · 共 ${total} 条`}
        </span>
        <Button
          variant="outline"
          disabled={total !== undefined ? page * 25 >= total : data.length < 25}
          data-document-read-control
          onClick={() => setPage(page + 1)}
        >
          下一页
        </Button>
      </div>
    </section>
  );
}
export function DocumentCreate({ kind }: { kind: DocumentKind }) {
  const documentId = useRef(getDocumentCreationId(kind));
  const pending = useRef(false);
  const submittedCreate = useRef<string | null>(null);
  const [recoveredId, setRecoveredId] = useState<string | null>(null);
  const config = documentConfig[kind],
    provider = useDataProvider(),
    navigate = useNavigate();
  const [values, setValues] = useState<Values>({ name: "" }),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState("");
  const [customer, setCustomer] = useState<{
    formalCustomerId: string;
    snapshot: Record<string, unknown>;
  } | null>(null);
  const signature = editableSignature({ name: values.name, customer }, [
    "name",
    "customer",
  ]);
  const [baseline, setBaseline] = useState(signature);
  useAppDraft(signature !== baseline);
  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (pending.current || recoveredId) return;
    submittedCreate.current ??= signature;
    pending.current = true;
    setBusy(true);
    setFailure("");
    try {
      const { data } = await createDocument(
        provider,
        kind,
        String(values.name || ""),
        customer || undefined,
        documentId.current,
      );
      setBaseline(signature);
      finishDocumentCreation(kind, documentId.current);
      navigate(`${config.path}/${data.id}`);
    } catch (cause) {
      setFailure(errorMessage(cause));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <section className={"ds-order-create ds-page space-y-4"}>
      <AtomicSaveRecovery
        kind={kind}
        documentId={documentId.current}
        creation
      />
      <Link className="underline" to={config.path}>
        返回{config.plural}
      </Link>
      <h1 className="text-3xl font-semibold">新建{config.label}</h1>
      <p>
        直接创建{config.label}。如需复制已有单据，请打开其详情页并使用“创建
        {config.label}”。
      </p>
      <form className="space-y-4" onSubmit={create}>
        <fieldset disabled={busy} className="space-y-4">
          <WorkflowFields
            fields={[{ key: "name", label: "采购方名称", required: true }]}
            values={values}
            onChange={setValues}
          />
          <label className="flex max-w-sm flex-col gap-1">
            正式客户（可选）
            <FormalCustomerSelector
              value={customer?.formalCustomerId}
              onSelect={({ formalCustomerId, snapshot }) => {
                if (!formalCustomerId || !snapshot) return setCustomer(null);
                setCustomer({ formalCustomerId, snapshot });
                setValues({ ...values, name: snapshot.name });
              }}
            />
          </label>
          <Button type="submit" disabled={!!recoveredId}>
            创建{config.label}
          </Button>
        </fieldset>
        {failure && !recoveredId && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={async () => {
              if (pending.current) return;
              pending.current = true;
              setBusy(true);
              try {
                const result = await resolveDocumentSave(
                  provider,
                  kind,
                  documentId.current,
                );
                if (result) {
                  finishDocumentCreation(kind, documentId.current);
                  if (submittedCreate.current === signature) {
                    setBaseline(signature);
                    navigate(`${config.path}/${result.document_id}`);
                  } else {
                    setRecoveredId(result.document_id);
                    setFailure(
                      "原请求已创建成功；当前输入已保留，未写入已创建单据。",
                    );
                  }
                } else setFailure("尚未查询到已提交结果，请保留当前内容。");
              } catch (cause) {
                setFailure(errorMessage(cause));
              } finally {
                pending.current = false;
                setBusy(false);
              }
            }}
          >
            查询创建结果
          </Button>
        )}
        {recoveredId && (
          <Link to={`${config.path}/${recoveredId}`} className="underline">
            查看原请求创建的单据
          </Link>
        )}
        {failure && <p role="alert">{failure}</p>}
      </form>
    </section>
  );
}
export function DocumentDetail({ kind }: { kind: DocumentKind }) {
  const { id = "" } = useParams(),
    config = documentConfig[kind];
  const snapshot = useParallelDocumentSnapshot(kind, id);
  const { data, isPending, isSuccess, isFetching, error, refetch } = useGetOne(
    config.resource,
    {
      id,
    },
  );
  if (isPending) return <p>正在加载{config.label}…</p>;
  if (!data)
    return (
      <p role="alert">
        无法加载此{config.label}。{" "}
        <Link className="underline" to={config.path}>
          返回{config.plural}
        </Link>
      </p>
    );
  return (
    <DocumentEditor
      key={`${kind}:${id}`}
      kind={kind}
      record={data}
      snapshot={snapshot}
      onSaved={refetch}
      headerReady={isSuccess && !isFetching && !error}
      headerError={!!error}
    />
  );
}
const buyerFields: Field[] = [
  { key: "counterparty_snapshot.name", label: "采购方名称", required: true },
  { key: "counterparty_snapshot.company", label: "公司名称" },
  { key: "counterparty_snapshot.contact", label: "联系人姓名" },
  { key: "counterparty_snapshot.email", label: "邮箱", type: "email" },
  { key: "counterparty_snapshot.phone", label: "电话" },
  { key: "counterparty_snapshot.whatsapp", label: "WhatsApp" },
  { key: "counterparty_snapshot.country", label: "国家/地区" },
  {
    key: "counterparty_snapshot.address",
    label: "采购方地址",
    type: "textarea",
  },
  { key: "counterparty_snapshot.consignee", label: "收货人" },
  {
    key: "counterparty_snapshot.consignee_contact",
    label: "收货联系人",
  },
  {
    key: "counterparty_snapshot.shipping_address",
    label: "收货地址",
    type: "textarea",
  },
  {
    key: "counterparty_snapshot.billing_address",
    label: "账单地址",
    type: "textarea",
  },
];
const termsFields: Field[] = [
  { key: "price_term", label: "价格条款" },
  { key: "shipment_method", label: "运输方式" },
  {
    key: "terms_snapshot.payment_terms",
    label: "付款条款",
    type: "textarea",
  },
  {
    key: "terms_snapshot.delivery_terms",
    label: "交付条款",
    type: "textarea",
  },
  { key: "terms_snapshot.lead_time", label: "交期" },
  {
    key: "terms_snapshot.clauses",
    label: "商务条款",
    type: "textarea",
  },
  { key: "bank_snapshot.details", label: "银行信息", type: "textarea" },
  { key: "discount", label: "折扣" },
  { key: "deposit_due_at", label: "定金到期日" },
  { key: "balance_due_at", label: "尾款到期日" },
  { key: "terms_snapshot.credit_days", label: "账期（送货后天数）" },
];
function DocumentEditor({
  kind,
  record: initialRecord,
  snapshot,
  onSaved,
  headerReady,
  headerError,
}: {
  kind: DocumentKind;
  record: RaRecord;
  snapshot: ReturnType<typeof useParallelDocumentSnapshot>;
  onSaved: () => Promise<unknown>;
  headerReady: boolean;
  headerError: boolean;
}) {
  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get("tab");
  const cache = useQueryClient();
  const config = documentConfig[kind],
    provider = useDataProvider();
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [failed, setFailed] = useState(false);
  type ExportFormat = "xlsx" | "pdf";
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const [missingCodes, setMissingCodes] = useState<{
    rows: number[];
    format: ExportFormat;
  } | null>(null);
  const record = (snapshot.data?.header ?? initialRecord) as RaRecord;
  const items = {
    ...snapshot,
    data: snapshot.data?.items as CommercialItem[] | undefined,
  };
  const itemsReady =
    headerReady &&
    items.isSuccess &&
    !items.isFetching &&
    !items.isPlaceholderData &&
    Array.isArray(items.data);
  const session = useDocumentEditSession(record, items.data, {
    readyForEdit: itemsReady,
  });
  const confirmDiscard = useUnsavedDocumentGuard(session.dirty);
  const totals = quoteTotals(session.items, session.values);
  const exportOrder = async (
    format: ExportFormat,
    allowBlankCustomerCodes = false,
  ) => {
    if (kind !== "order" || !itemsReady || exporting) return;
    if (session.editing) {
      setFailed(true);
      setMessage("请先保存当前 Order，再导出已保存的快照。");
      return;
    }
    const model = normalizeOrderExportModel(record, items.data || []);
    const missing = missingCustomerCodePositions(model);
    if (missing.length && !allowBlankCustomerCodes) {
      setMissingCodes({ rows: missing, format });
      return;
    }
    setMissingCodes(null);
    setExporting(format);
    setFailed(false);
    setMessage("");
    try {
      const response = await fetch(orderTemplateUrl);
      if (!response.ok) throw new Error("订单模板加载失败，请重试。");
      const template = await response.arrayBuffer();
      const { renderOrderXlsx } = await import("./orderXlsxRenderer");
      const xlsx = await renderOrderXlsx(model, template, {
        confirmMissing: (message) => window.confirm(message),
      });
      const filename = documentXlsxFilename(record, "ORDER");
      if (format === "pdf") {
        const { orderXlsxToPdf } = await import("./orderPdfRenderer");
        download(
          await orderXlsxToPdf(xlsx),
          "application/pdf",
          filename.replace(/(?:\.pdf)?\.xlsx$/i, ".pdf"),
        );
        return;
      }
      download(
        xlsx,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        filename,
      );
    } catch (cause) {
      setFailed(true);
      setMessage(errorMessage(cause));
    } finally {
      setExporting(null);
    }
  };
  const exportPi = async () => {
    if (kind !== "pi" || !itemsReady) return;
    if (session.editing) {
      setFailed(true);
      setMessage("请先保存当前 PI，再导出已保存的快照。");
      return;
    }
    const model = normalizePiExportModel(record, items.data || []);
    try {
      const template = await fetch(piTemplateUrl).then((response) =>
        response.arrayBuffer(),
      );
      const { renderPiXlsx } = await import("./piXlsxRenderer");
      const xlsx = await renderPiXlsx(model, template, {
        confirmMissing: (message) => window.confirm(message),
      });
      download(
        xlsx,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        documentXlsxFilename(record, "PI"),
      );
    } catch (cause) {
      setFailed(true);
      setMessage(errorMessage(cause));
    }
  };
  const phone = useIsMobile();
  const savePending = useRef(false);
  const submittedDraft = useRef<string | null>(null);
  const [recoveredSave, setRecoveredSave] = useState<DocumentSnapshot | null>(
    null,
  );
  const draftSignature = () => JSON.stringify([session.values, session.items]);
  async function save() {
    if (savePending.current || recoveredSave || session.pasting) return;
    submittedDraft.current ??= draftSignature();
    savePending.current = true;
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      const result = await saveDocumentAtomically(provider, {
        kind: kind,
        documentId: String(record.id),
        expectedRevision: Number(session.values.revision),
        header: documentHeaderWrite(kind, session.values),
        items: session.items,
      });
      cache.setQueryData(["document-snapshot", kind, record.id], result);
      session.commit(result.header, result.items as CommercialItem[]);
      submittedDraft.current = null;
      // The RPC returned the committed header and lines. Refresh active views
      // (including the header) once, without blocking feedback on unrelated reads.
      void cache.invalidateQueries();
      setMessage(`${config.label}已保存。`);
    } catch (cause) {
      setFailed(true);
      setMessage(errorMessage(cause));
    } finally {
      savePending.current = false;
      setBusy(false);
    }
  }
  const details: Field[] = [
    ...buyerFields,
    {
      key: "status",
      label: `${config.label}状态`,
      choices: statusOptions(kind)
        .filter(({ value }) =>
          record.status === "voided" ? value === "voided" : value !== "voided",
        )
        .map(({ value, label }) => ({ id: value, label })),
      required: true,
    },
    ...(kind === "pi"
      ? [
          {
            key: "terms_snapshot.valid_until",
            label: "有效期至",
          },
        ]
      : [{ key: "purchase_order_number", label: "客户 PO 编号" }]),
  ];
  const delivery: Field[] =
    kind === "order"
      ? [
          {
            key: "expected_delivery_at",
            label: "预计交付",
          },
          {
            key: "actual_delivery_at",
            label: "实际交付",
          },
        ]
      : [
          {
            key: "terms_snapshot.expected_delivery",
            label: "预计交付",
          },
        ];
  const tabs = [
    { name: "采购方与详情", fields: details },
    { name: "条款与费用", fields: termsFields },
    {
      name: "交付与备注",
      fields: [
        ...delivery,
        {
          key: "notes",
          label: `${config.label}备注`,
          type: "textarea" as const,
        },
      ],
    },
  ];
  const secondary = (
    <>
      {tabs.map((tab) => (
        <TabsTrigger key={tab.name} value={tab.name}>
          {tab.name}
        </TabsTrigger>
      ))}
      <TabsTrigger value="history">记录</TabsTrigger>
    </>
  );
  const otherTabs = phone ? (
    <details
      className="dp-tabs"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget))
          e.currentTarget.open = false;
      }}
    >
      <summary>更多⌄</summary>
      <div
        onClick={(e) => {
          const menu = e.currentTarget.closest("details");
          if (menu) menu.open = false;
        }}
      >
        {secondary}
      </div>
    </details>
  ) : (
    secondary
  );
  const editActions = (
    <>
      {session.editing ? (
        <div className="flex gap-2">
          <Button
            type="button"
            disabled={busy || session.pasting || !!recoveredSave}
            onClick={() => void save()}
          >
            保存
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy || session.pasting}
            onClick={session.cancel}
          >
            取消
          </Button>
        </div>
      ) : (
        <Button type="button" disabled={!itemsReady} onClick={session.start}>
          编辑
        </Button>
      )}
    </>
  );
  const deleteAction = (
    <RecordDelete
      kind={kind}
      id={String(record.id)}
      label={String(record.document_number)}
      redirectTo={config.path}
      disabled={busy || session.editing}
    />
  );
  const back = useDocumentBackLink(config.path);
  const backLink = (
    <Link
      className="underline"
      {...back}
      onClick={(event) => {
        if (confirmDiscard()) return;
        event.preventDefault();
      }}
    >
      ← 返回{config.plural}
    </Link>
  );
  const headerErrorNotice = headerError && (
    <p role="alert">
      单据数据刷新失败，当前修改已保留。
      <Button type="button" variant="outline" onClick={() => void onSaved()}>
        重试加载单据
      </Button>
    </p>
  );
  const missingCodesNotice = kind === "order" &&
    !session.editing &&
    missingCodes && (
      <div className="space-y-2" role="alert">
        <p>
          第 {missingCodes.rows.join("、")} 行缺少客户货号；导出后对应的 ITEM.NO
          将留空。
        </p>
        <div className="flex gap-2">
          <Button
            type="button"
            onClick={() => void exportOrder(missingCodes.format, true)}
          >
            仍要导出（留空）
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setMissingCodes(null)}
          >
            取消导出
          </Button>
        </div>
      </div>
    );
  const languageSelector = (
    <ProductLanguageSelector
      value={session.values.document_language}
      editable={session.editing}
      items={session.items}
      onChange={(language, nextItems) => {
        session.setValues({ ...session.values, document_language: language });
        if (nextItems) session.setItems(nextItems);
      }}
    />
  );
  const headerSummary = (
    <DocumentHeaderSummary
      kind={kind}
      editable={session.editing}
      values={session.values}
      onChange={session.setValues}
    />
  );
  const exportDetails =
    kind === "order" ? (
      <OrderExportDetails
        values={session.values}
        editable={session.editing}
        onChange={session.setValues}
      />
    ) : (
      <PiExportDetails
        values={session.values}
        editable={session.editing}
        onChange={session.setValues}
      />
    );
  const financialSummary = items.error ? (
    <p role="alert">
      无法加载产品项或合计。{" "}
      <Button data-document-read-control onClick={() => items.refetch()}>
        重试
      </Button>
    </p>
  ) : items.isPending ? (
    <p>正在加载合计…</p>
  ) : (
    <DocumentFinancialSummary
      editable={session.editing}
      items={session.items}
      values={session.values}
      onChange={session.setValues}
    />
  );
  const depositSummary = !items.error && !items.isPending && (
    <DepositBalanceSummary
      editable={session.editing}
      total={totals.total}
      currency={String(session.values.currency || "USD")}
      values={session.values}
      onChange={session.setValues}
    />
  );
  const lineItems = items.data && (
    <CommercialLineItemsTable
      phoneSettings={languageSelector}
      phoneSave={{
        run: save,
        disabled: busy || session.pasting || !!recoveredSave,
      }}
      kind={kind}
      documentId={String(record.id)}
      items={session.items}
      currency={String(session.values.currency)}
      documentLanguage={documentLanguage(session.values.document_language)}
      onChanged={items.refetch}
      editable={session.editing}
      onItemsChange={session.setItems}
      onPasteBusy={session.setPasting}
      onAppendLines={session.appendLines}
      onBlankRowsDirtyChange={session.setBlankRowsDirty}
      orderCustomerCodeVisible={
        kind === "order" &&
        orderCustomerCodeVisible(session.values.terms_snapshot, session.items)
      }
      onOrderCustomerCodeVisibleChange={(visible) => {
        const terms = session.values.terms_snapshot as
          | Record<string, unknown>
          | undefined;
        session.setValues({
          ...session.values,
          terms_snapshot: withOrderExportSnapshot(terms, {
            ...orderExportSnapshot(terms),
            customer_code_visible: visible,
          }),
        });
      }}
    />
  );
  const fieldForm = (fields: Field[]) => (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <fieldset disabled={busy || !session.editing} className="space-y-4">
        <WorkflowFields
          fields={fields}
          values={session.values}
          onChange={session.setValues}
        />
      </fieldset>
    </form>
  );
  const footer = (
    <>
      {failed && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={async () => {
            if (savePending.current) return;
            savePending.current = true;
            setBusy(true);
            try {
              const result = await resolveDocumentSave(
                provider,
                kind,
                String(record.id),
              );
              if (result) {
                cache.setQueryData(
                  ["document-snapshot", kind, record.id],
                  result,
                );
                if (submittedDraft.current === draftSignature()) {
                  session.commit(
                    result.header,
                    result.items as CommercialItem[],
                  );
                  submittedDraft.current = null;
                  setMessage("已确认保存结果。");
                } else {
                  setRecoveredSave(result);
                  setMessage(
                    "原请求已保存成功；当前修改尚未保存，已保留。请核对后选择是否加载已保存版本。",
                  );
                }
                setFailed(false);
                await Promise.allSettled([
                  onSaved(),
                  cache.invalidateQueries(),
                ]);
              } else setMessage("尚未查询到已提交结果，请保留当前草稿。");
            } catch (cause) {
              setMessage(errorMessage(cause));
            } finally {
              savePending.current = false;
              setBusy(false);
            }
          }}
        >
          查询保存结果
        </Button>
      )}
      {recoveredSave && (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            session.commit(
              recoveredSave.header,
              recoveredSave.items as CommercialItem[],
            );
            setRecoveredSave(null);
            submittedDraft.current = null;
            setMessage("已加载原请求保存的版本。");
          }}
        >
          放弃当前修改并加载已保存版本
        </Button>
      )}
      {message && <p role={failed ? "alert" : "status"}>{message}</p>}
    </>
  );
  if (kind === "order") {
    // Every tab stays mounted so unsaved edits survive switching tabs.
    const pane = "space-y-4 pt-2 data-[state=inactive]:hidden";
    return (
      <section className={"ds-order-editor ds-page space-y-4"}>
        <AtomicSaveRecovery kind={kind} documentId={String(record.id)} />
        <div className="text-sm">{backLink}</div>
        <OrderSummaryBar
          record={record}
          total={totals.total}
          title={documentTitle(record, `草稿${config.label}`)}
          actions={
            <>
              {editActions}
              {(["xlsx", "pdf"] as const).map((format) => (
                <Button
                  key={format}
                  type="button"
                  variant="outline"
                  disabled={
                    session.editing || !itemsReady || exporting !== null
                  }
                  onClick={() => void exportOrder(format)}
                >
                  {exporting === format
                    ? "生成中…"
                    : "导出 " + format.toUpperCase()}
                </Button>
              ))}
              {!session.editing && <OrderCustomerArchive record={record} />}
              {deleteAction}
            </>
          }
        />
        {headerErrorNotice}
        <OrderFlowChain record={record} />
        {missingCodesNotice}
        <Tabs
          defaultValue={initialTab === "payments" ? "payments" : "items"}
          className="space-y-2"
        >
          <TabsList className="flex h-auto flex-wrap justify-start">
            <TabsTrigger value="items">产品明细</TabsTrigger>
            <TabsTrigger value="payments">收款</TabsTrigger>
            <TabsTrigger value="production">生产</TabsTrigger>
            {otherTabs}
          </TabsList>
          <TabsContent forceMount value="items" className={pane}>
            {!phone && languageSelector}
            {lineItems}
            {financialSummary}
          </TabsContent>
          <TabsContent forceMount value="payments" className={pane}>
            {depositSummary}
            {items.data && (
              <section className="space-y-3">
                <h2 className="text-xl font-semibold">订单收款</h2>
                <OrderPayments
                  order={record}
                  total={totals.total}
                  editable={!session.editing}
                />
              </section>
            )}
          </TabsContent>
          <TabsContent forceMount value="production" className={pane}>
            {!session.editing ? (
              <>
                <OrderProductionInstructions id={record.id} />
                <OrderProductionPanel order={record} />
              </>
            ) : (
              <p className="text-muted-foreground">保存订单后再安排生产。</p>
            )}
          </TabsContent>
          {tabs.map((tab, index) => (
            <TabsContent
              forceMount
              key={tab.name}
              value={tab.name}
              className={pane}
            >
              {index === 0 && headerSummary}
              {index === 1 && exportDetails}
              {fieldForm(tab.fields)}
            </TabsContent>
          ))}
          <TabsContent forceMount value="history" className={pane}>
            <DocumentSources record={record} detail />
            <StatusHistoryPanel
              resourceType={kind}
              resourceId={String(record.id)}
            />
          </TabsContent>
        </Tabs>
        {footer}
      </section>
    );
  }
  // PI: same layout as the order page, every tab mounted to keep edits.
  const piPane = "space-y-4 pt-2 data-[state=inactive]:hidden";
  return (
    <section className={"ds-order-editor ds-page space-y-4"}>
      <AtomicSaveRecovery kind={kind} documentId={String(record.id)} />
      <div className="text-sm">{backLink}</div>
      <PiSummaryBar
        record={record}
        total={totals.total}
        title={documentTitle(record, `草稿${config.label}`)}
        actions={
          <>
            {editActions}
            <Button
              type="button"
              variant="outline"
              disabled={session.editing || !itemsReady}
              onClick={() => void exportPi()}
            >
              导出 XLSX
            </Button>
            {deleteAction}
          </>
        }
      />
      {headerErrorNotice}
      <PiFlowChain record={record} />
      <DocumentConversion
        source="pi"
        sourceId={String(record.id)}
        expectedSourceRevision={Number(record.revision)}
      />
      <Tabs defaultValue="items" className="space-y-2">
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="items">产品明细</TabsTrigger>
          <TabsTrigger value="payments">收款条件</TabsTrigger>
          {otherTabs}
        </TabsList>
        <TabsContent forceMount value="items" className={piPane}>
          {!phone && languageSelector}
          {lineItems}
          {financialSummary}
        </TabsContent>
        <TabsContent forceMount value="payments" className={piPane}>
          {depositSummary}
        </TabsContent>
        {tabs.map((tab, index) => (
          <TabsContent
            forceMount
            key={tab.name}
            value={tab.name}
            className={piPane}
          >
            {index === 0 && headerSummary}
            {index === 1 && exportDetails}
            {fieldForm(tab.fields)}
          </TabsContent>
        ))}
        <TabsContent forceMount value="history" className={piPane}>
          <p className="text-muted-foreground text-sm">
            修改仅应用于此{config.label}的快照；来源单据保留原始值。
          </p>
          <DocumentSources record={record} detail />
          <StatusHistoryPanel
            resourceType={kind}
            resourceId={String(record.id)}
          />
        </TabsContent>
      </Tabs>
      {footer}
    </section>
  );
}
