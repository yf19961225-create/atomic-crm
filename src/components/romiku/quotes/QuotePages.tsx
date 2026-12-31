import { DocumentExportButtons } from "../orders/DocumentExport";
import {
  type ExportFormat,
  downloadDocument,
} from "../orders/documentDownload";
import { useIsMobile } from "@/hooks/use-mobile";
import { useListParams } from "../shared/useListParams";
import {
  useDocumentBackLink,
  useDocumentListPosition,
} from "../commercial/useDocumentListPosition";
import { ProductLanguageSelector } from "../commercial/ProductLanguageSelector";
import { documentLanguage } from "../commercial/productLanguage";
import { AtomicSaveRecovery } from "../commercial/AtomicSaveRecovery";
import {
  saveDocumentAtomically,
  resolveDocumentSave,
  type DocumentSnapshot,
} from "../commercial/atomicDocumentSave";
import {
  documentTitle,
  documentXlsxFilename,
} from "../commercial/documentIdentity";
import { QuoteInquirySource } from "../inquiries/InquiryQuoteLinks";
import websiteQuoteTemplateUrl from "@/assets/quote-templates/ROMIKU_报价单_网站询盘来源模板.xlsx?url";
import { StatusHistoryPanel } from "../shared/StatusHistoryPanel";
import { BulkActions } from "../shared/BulkActions";
import { usePageSelection } from "../shared/usePageSelection";
import { RecordDelete } from "../shared/RecordDelete";
import { useModuleSearch, useRetainedRows } from "../search/useBusinessSearch";
import { SearchInput } from "../search/SearchInput";
import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { useDataProvider, useGetList, useGetOne, type RaRecord } from "ra-core";
import { useQueryClient } from "@tanstack/react-query";
import {
  useDocumentPrefetch,
  useParallelDocumentSnapshot,
} from "../commercial/documentPrefetch";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WorkflowFields, type Field } from "../outbound/WorkflowFields";
import { errorMessage } from "../outbound/RelatedRecords";
import {
  calculateQuoteUsdUnitPrice,
  quoteHeaderWrite,
  quoteTotals,
  quoteStatuses,
} from "./quoteWorkflow";
import { QuoteExportDetails } from "./QuoteExportDetails";
import { QuoteFxPricing } from "./QuoteFxPricing";
import {
  CopyQuoteVersionButton,
  QuoteFlowChain,
  QuoteMarginPanel,
  QuoteSummaryBar,
  useQuoteMargins,
} from "./QuoteInsights";
import { normalizeQuoteExportModel } from "./quoteExportModel";
import { CommercialLineItemsTable } from "../commercial/CommercialLineItemsTable";
import { DocumentFinancialSummary } from "../commercial/DocumentFinancialSummary";
import { DocumentHeaderSummary } from "../commercial/DocumentHeaderSummary";
import type { CommercialItem } from "../commercial/commercialLineItems";
import {
  useDocumentEditSession,
  useUnsavedDocumentGuard,
} from "../commercial/useDocumentEditSession";
import { DocumentConversion } from "../orders/DocumentConversion";
import { quoteStatusChoices, quoteStatusLabel } from "../commercialLabels";
import { InlineStatusSelect } from "../shared/InlineStatusSelect";
import quoteTemplateUrl from "@/assets/quote-templates/ROMIKU_报价单_模板.xlsx?url";

function SourceLinks({
  record,
  detail = false,
}: {
  record: RaRecord;
  detail?: boolean;
}) {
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
      {record.outbound_company_id && (
        <Link
          className="underline"
          to={`/outbound-development?record=${encodeURIComponent(record.outbound_company_id)}`}
        >
          主动开发
        </Link>
      )}
      {record.formal_customer_id && (
        <Link
          className="underline"
          to={`/formal-customers?record=${encodeURIComponent(record.formal_customer_id)}`}
        >
          正式客户
        </Link>
      )}
      {!record.source_website_inquiry_id &&
        !record.outbound_company_id &&
        !record.formal_customer_id && <span>直接创建</span>}
    </div>
  );
}
export function QuoteList() {
  const prefetch = useDocumentPrefetch("quote", "romiku_quotes");
  const {
    page,
    setPage,
    status,
    setStatus,
    search: committedSearch,
    setSearch: setCommittedSearch,
  } = useListParams({ field: "created_at", order: "DESC" });
  const [searchInput, setSearchInput] = useState(committedSearch);
  const searchResult = useModuleSearch(
    "quote",
    "romiku_quote_totals",
    committedSearch,
    page,
    status ? { status } : {},
  );
  const ordinary = useGetList(
    "romiku_quote_totals",
    {
      pagination: { page, perPage: 25 },
      sort: { field: "created_at", order: "DESC" },
      filter: {
        ...(status ? { status } : {}),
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
    JSON.stringify([page, committedSearch, status]),
    page,
    total,
    isPending || !!error,
    setPage,
  );
  return (
    <section className="ds-quote-list ds-page space-y-4">
      <div className="ds-page-heading flex items-center justify-between">
        <h1 className="text-3xl font-semibold">报价单</h1>
        <Button asChild>
          <Link to="/quotes/new">新建报价单</Link>
        </Button>
      </div>
      <p className="text-muted-foreground">
        独立报价单保留来源历史，并可编辑采购方、产品和商务快照。
      </p>
      <div
        data-document-read-control
        className="ds-list-toolbar flex flex-wrap gap-4"
      >
        <SearchInput
          label={"搜索报价单"}
          value={searchInput}
          onChange={setSearchInput}
          onSubmit={(next) => {
            if (next === committedSearch && page === 1) void refetch();
            setCommittedSearch(next);
          }}
          onClear={() => {
            setSearchInput("");
            setCommittedSearch("");
          }}
          busy={isFetching}
        />
        <label>
          状态{" "}
          <select
            className="rounded border p-2"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
            }}
          >
            <option value="">全部状态</option>
            {quoteStatuses.map((value) => (
              <option key={value} value={value}>
                {quoteStatusLabel(value)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <BulkActions
        kind="quote"
        ids={selection.ids}
        onDone={selection.clear}
        disabled={isPending || !!error}
      />
      {isPending && !data.length && <p>正在加载报价单…</p>}
      {isFetching && !!data.length && <p role="status">搜索中…</p>}
      {error && (
        <div role="alert">
          {committedSearch ? "搜索失败。" : "无法加载报价单。"}{" "}
          <Button
            data-document-read-control
            variant="outline"
            onClick={() => refetch()}
          >
            重试
          </Button>
        </div>
      )}
      <div className="ds-table-scroll overflow-x-auto rounded border">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted">
            <tr>
              <th className="p-3">{selection.header}</th>
              {[
                "报价单",
                "采购方",
                "来源",
                "状态",
                "日期",
                "有效期至",
                "合计",
              ].map((label) => (
                <th key={label} className="p-3">
                  {label}
                </th>
              ))}
              <th className="p-3">操作</th>
            </tr>
          </thead>
          <tbody>
            {data.map((record) => (
              <tr key={record.id} className="border-t">
                <td className="p-3">{selection.checkbox(record)}</td>
                <td className="p-3">
                  <Link
                    className="font-medium underline"
                    to={`/quotes/${record.id}`}
                    {...listPosition}
                    onPointerEnter={() => prefetch(record.id)}
                    onFocus={() => prefetch(record.id)}
                  >
                    {documentTitle(record)}
                  </Link>
                </td>
                <td className="p-3">{record.counterparty_snapshot?.name}</td>
                <td className="p-3">
                  <SourceLinks record={record} />
                </td>
                <td className="p-3">
                  <InlineStatusSelect
                    resource="romiku_quotes"
                    showAge
                    statusChangedAt={record.status_changed_at}
                    recordId={String(record.id)}
                    recordLabel={record.document_number || "报价单"}
                    status={String(record.status || quoteStatuses[0])}
                    choices={quoteStatuses.map((value) => ({
                      value,
                      label: quoteStatusLabel(value),
                    }))}
                  />
                </td>
                <td className="p-3">{record.document_date}</td>
                <td className="p-3">{record.valid_until || "—"}</td>
                <td className="p-3">
                  {record.currency} {Number(record.total).toFixed(2)}
                </td>
                <td className="p-3">
                  <RecordDelete
                    kind="quote"
                    id={String(record.id)}
                    label={String(
                      record.document_number || record.name || record.id,
                    )}
                    onDeleted={() => {
                      selection.clear();
                      if (data.length === 1 && page > 1) setPage(page - 1);
                    }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!isPending && !error && !data.length && (
          <p className="p-6 text-center">未找到报价单。</p>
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
          第 {page} 页{total !== undefined && ` · 共 ${total} 张报价单`}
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
export function QuoteDetail() {
  const { id = "" } = useParams();
  const snapshot = useParallelDocumentSnapshot("quote", id);
  const { data, isPending, isSuccess, isFetching, error, refetch } = useGetOne(
    "romiku_quotes",
    {
      id,
    },
  );
  if (isPending)
    return (
      <div>
        <p>正在加载报价单数据…</p>
        <Button disabled>编辑</Button>
      </div>
    );
  if (!data)
    return (
      <p role="alert">
        无法加载此报价单。{" "}
        <Link to="/quotes" className="underline">
          返回报价单
        </Link>
      </p>
    );
  return (
    <QuoteEditor
      key={id}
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
  { key: "counterparty_snapshot.email", label: "邮箱", type: "email" },
  { key: "counterparty_snapshot.whatsapp", label: "WhatsApp" },
  { key: "counterparty_snapshot.country", label: "国家/地区" },
  { key: "counterparty_snapshot.address", label: "地址", type: "textarea" },
  {
    key: "status",
    label: "报价单状态",
    required: true,
    choices: quoteStatusChoices,
  },
  { key: "valid_until", label: "有效期至" },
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
  { key: "bank_snapshot.details", label: "银行信息", type: "textarea" },
  { key: "discount", label: "折扣" },
  { key: "notes", label: "报价单备注", type: "textarea" },
];
function QuoteEditor({
  record: initialRecord,
  snapshot,
  onSaved,
  headerReady,
  headerError,
}: {
  record: RaRecord;
  snapshot: ReturnType<typeof useParallelDocumentSnapshot>;
  onSaved: () => Promise<unknown>;
  headerReady: boolean;
  headerError: boolean;
}) {
  const provider = useDataProvider();
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const [failed, setFailed] = useState(false);
  const record = (snapshot.data?.header ?? initialRecord) as RaRecord;
  const items = {
    ...snapshot,
    data: snapshot.data?.items as CommercialItem[] | undefined,
  };
  const quoteReadyForEdit =
    headerReady &&
    items.isSuccess &&
    !items.isFetching &&
    !items.isPlaceholderData &&
    Array.isArray(items.data);
  const session = useDocumentEditSession(record, items.data, {
    readyForEdit: quoteReadyForEdit,
    normalizeQuoteSpecification: true,
  });
  const confirmDiscard = useUnsavedDocumentGuard(session.dirty);
  // A quote that was just created opens straight into editing.
  const [searchParams, setSearchParams] = useSearchParams();
  const openForEdit = searchParams.get("edit") === "1";
  const { start: startEditing } = session;
  useEffect(() => {
    if (!openForEdit || !quoteReadyForEdit) return;
    startEditing();
    setSearchParams({}, { replace: true });
  }, [openForEdit, quoteReadyForEdit, startEditing, setSearchParams]);
  const [focusNewLine] = useState(openForEdit);
  const repriceQuoteItems = (rate: number) =>
    session.items.map((item) => {
      if (
        item.source_cny_unit_price === null ||
        item.source_cny_unit_price === undefined
      )
        return item;
      return {
        ...item,
        unit_price: calculateQuoteUsdUnitPrice(
          item.source_cny_unit_price,
          rate,
        ),
      };
    });
  const applyFxRate = (rate: number) => {
    session.setValues({ ...session.values, usd_cny_rate: rate });
    if (session.values.currency === "USD" && session.values.fx_enabled === true)
      session.setItems(repriceQuoteItems(rate));
  };
  const setFxEnabled = (enabled: boolean) => {
    session.setValues({ ...session.values, fx_enabled: enabled });
    const rate = Number(session.values.usd_cny_rate);
    if (enabled && Number.isFinite(rate) && rate > 0)
      session.setItems(repriceQuoteItems(rate));
  };
  const phone = useIsMobile();
  const savePending = useRef(false);
  const submittedDraft = useRef<string | null>(null);
  const [recoveredSave, setRecoveredSave] = useState<DocumentSnapshot | null>(
    null,
  );
  const draftSignature = () => JSON.stringify([session.values, session.items]);
  const save = async () => {
    if (savePending.current || recoveredSave || session.pasting) return;
    submittedDraft.current ??= draftSignature();
    savePending.current = true;
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      const result = await saveDocumentAtomically(provider, {
        kind: "quote",
        documentId: String(record.id),
        expectedRevision: Number(session.values.revision),
        header: quoteHeaderWrite(session.values, record),
        items: session.items,
      });
      cache.setQueryData(["document-snapshot", "quote", record.id], result);
      session.commit(result.header, result.items as CommercialItem[]);
      submittedDraft.current = null;
      // The RPC returned the committed header and lines. Refresh active views
      // (including the header) once, without blocking feedback on unrelated reads.
      void cache.invalidateQueries();
      setMessage("报价单已保存。");
    } catch (cause) {
      setFailed(true);
      setMessage(errorMessage(cause));
    } finally {
      savePending.current = false;
      setBusy(false);
    }
  };
  const exportQuote = async (format: ExportFormat) => {
    if (exporting) return;
    if (!quoteReadyForEdit) {
      setFailed(true);
      setMessage("请等待报价单及产品明细加载完成后再导出。");
      return;
    }
    if (session.editing) {
      setFailed(true);
      setMessage("请先保存当前 Quote，再导出已保存的快照。");
      return;
    }
    setExporting(format);
    setFailed(false);
    setMessage("");
    try {
      const model = normalizeQuoteExportModel(record, items.data || []);
      const template = await fetch(
        model.templateKind === "website"
          ? websiteQuoteTemplateUrl
          : quoteTemplateUrl,
      ).then((response) => response.arrayBuffer());
      const { renderQuoteXlsx } = await import("./quoteXlsxRenderer");
      const xlsx = await renderQuoteXlsx(model, template, {
        confirmMissing: (message) => window.confirm(message),
      });
      await downloadDocument(
        xlsx,
        "quote",
        format,
        documentXlsxFilename(record, "QUOTE"),
      );
    } catch (cause) {
      setFailed(true);
      setMessage(errorMessage(cause));
    } finally {
      setExporting(null);
    }
  };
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
  const back = useDocumentBackLink("/quotes");
  const margins = useQuoteMargins(
    { ...record, ...session.values },
    session.items,
  );
  return (
    <section className="ds-order-editor ds-page space-y-4">
      <AtomicSaveRecovery kind="quote" documentId={String(record.id)} />
      <Link
        {...back}
        className="underline"
        onClick={(event) => {
          if (confirmDiscard()) return;
          event.preventDefault();
        }}
      >
        返回报价单
      </Link>
      <QuoteSummaryBar
        record={{ ...record, ...session.values }}
        title={documentTitle(record, "草稿报价单")}
        total={quoteTotals(session.items, session.values).total}
        margin={margins.margin}
        actions={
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
              <Button
                type="button"
                onClick={session.start}
                disabled={!quoteReadyForEdit}
                aria-describedby={
                  !quoteReadyForEdit ? "quote-edit-readiness" : undefined
                }
              >
                编辑
              </Button>
            )}
            <RecordDelete
              kind="quote"
              id={String(record.id)}
              label={String(record.document_number)}
              redirectTo="/quotes"
              disabled={busy || session.editing}
            />
            <CopyQuoteVersionButton
              record={record}
              items={items.data}
              disabled={session.editing || !quoteReadyForEdit}
            />
          </>
        }
      />
      <QuoteFlowChain record={record} />
      {!session.editing && !quoteReadyForEdit && (
        <p id="quote-edit-readiness" className="text-muted-foreground text-sm">
          报价单产品数据加载完成后可编辑
        </p>
      )}
      {headerError && <p role="alert">报价单数据加载失败，请刷新后重试。</p>}
      <SourceLinks record={record} detail />
      <div className="flex flex-wrap gap-3">
        <DocumentConversion
          source="quote"
          sourceId={String(record.id)}
          expectedSourceRevision={Number(record.revision)}
        />
        <DocumentExportButtons
          disabled={session.editing || !quoteReadyForEdit}
          exporting={exporting}
          onExport={exportQuote}
        />
      </div>
      <p className="text-muted-foreground text-sm">
        保留来源链接；报价单修改仅应用于此单据。
      </p>
      <StatusHistoryPanel resourceType="quote" resourceId={String(record.id)} />
      {!phone && languageSelector}
      <DocumentHeaderSummary
        kind="quote"
        editable={session.editing}
        values={session.values}
        onChange={session.setValues}
      />
      <QuoteFxPricing
        currency={String(session.values.currency)}
        enabled={session.values.fx_enabled === true}
        rate={session.values.usd_cny_rate}
        editable={session.editing}
        onEnabledChange={setFxEnabled}
        onRateChange={applyFxRate}
      />
      <QuoteExportDetails
        editable={session.editing}
        values={session.values}
        onChange={session.setValues}
      />
      {items.error ? (
        <p role="alert">
          报价单产品数据加载失败，请刷新后重试。{" "}
          <Button
            data-document-read-control
            variant="outline"
            onClick={() => items.refetch()}
          >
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
      )}
      {quoteReadyForEdit && items.data?.length === 0 && !session.editing && (
        <p>此报价单暂无产品项，可编辑后添加。</p>
      )}
      <Tabs defaultValue="items" className="space-y-4">
        <TabsList>
          <TabsTrigger value="items">产品项</TabsTrigger>
          <TabsTrigger value="buyer">采购方与详情</TabsTrigger>
          <TabsTrigger value="terms">条款与费用</TabsTrigger>
        </TabsList>
        <TabsContent
          forceMount
          value="items"
          className="data-[state=inactive]:hidden"
        >
          {items.data && (
            <CommercialLineItemsTable
              phoneSettings={languageSelector}
              phoneSave={{
                run: save,
                disabled: busy || session.pasting || !!recoveredSave,
              }}
              kind="quote"
              documentId={String(record.id)}
              items={session.items}
              currency={String(session.values.currency)}
              quoteFxEnabled={
                session.values.currency === "USD" &&
                session.values.fx_enabled === true
              }
              quoteFxRate={session.values.usd_cny_rate}
              websiteSourceQuote={Boolean(record.source_website_inquiry_id)}
              documentLanguage={documentLanguage(
                session.values.document_language,
              )}
              onChanged={items.refetch}
              editable={session.editing}
              onItemsChange={session.setItems}
              onPasteBusy={session.setPasting}
              onAppendLines={session.appendLines}
              onBlankRowsDirtyChange={session.setBlankRowsDirty}
              focusBlankOnEdit={focusNewLine}
            />
          )}
          <div className="pt-4">
            <QuoteMarginPanel
              margins={margins}
              currency={String(session.values.currency || "USD")}
            />
          </div>
        </TabsContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
          className="space-y-4"
        >
          <TabsContent value="buyer">
            <fieldset disabled={busy || !session.editing} className="space-y-4">
              <WorkflowFields
                fields={buyerFields}
                values={session.values}
                onChange={session.setValues}
              />
            </fieldset>
          </TabsContent>
          <TabsContent value="terms">
            <fieldset disabled={busy || !session.editing} className="space-y-4">
              <WorkflowFields
                fields={termsFields}
                values={session.values}
                onChange={session.setValues}
              />
            </fieldset>
          </TabsContent>
          {failed && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={async () => {
                if (savePending.current) return;
                savePending.current = true;
                setBusy(true);
                try {
                  const result = await resolveDocumentSave(
                    provider,
                    "quote",
                    String(record.id),
                  );
                  if (result) {
                    cache.setQueryData(
                      ["document-snapshot", "quote", record.id],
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
        </form>
      </Tabs>
    </section>
  );
}
