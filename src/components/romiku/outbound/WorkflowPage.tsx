import "./inquiry-toolbar.css";
import { editableSignature } from "../updates/editableSnapshot";
import { useAppDraft } from "../updates/drafts";
import { useInquiryFreshness } from "../inquiries/useInquiryFreshness";
import { CustomerActions } from "../customers/CustomerActions";
import { userDisplayName } from "@/lib/userDisplayName";
import { InquiryQuoteLinks } from "../inquiries/InquiryQuoteLinks";
import { StatusHistoryPanel } from "../shared/StatusHistoryPanel";
import { InlineStatusSelect } from "../shared/InlineStatusSelect";
import { statusOptions } from "../shared/workflowStatus";
import { BulkActions } from "../shared/BulkActions";
import { usePageSelection } from "../shared/usePageSelection";
import { useModuleSearch, useRetainedRows } from "../search/useBusinessSearch";
import { SearchInput } from "../search/SearchInput";
import { RecordDelete } from "../shared/RecordDelete";
import { lazy, Suspense, useEffect, useRef, useState } from "react";

import { Link, useSearchParams } from "react-router";
import {
  useDataProvider,
  useGetList,
  useGetOne,
  useRefresh,
  type RaRecord,
} from "ra-core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  WorkflowFields,
  labelFor,
  valueAt,
  setValue,
  type Field,
  type Values,
} from "./WorkflowFields";
import {
  Contacts,
  Followups,
  errorMessage,
  formatDate,
  useRelated,
} from "./RelatedRecords";
import {
  deriveFollowupState,
  readRelated,
  saveWorkflowRecord,
  workflowResources,
  type Followup,
  type WorkflowKind,
} from "./workflow";
import { relationshipStatusLabel } from "../relationshipLabels";
import { normalizeUrl } from "../shared/urlNormalization";
import { useListParams } from "../shared/useListParams";
import { SortHeader } from "../shared/SortHeader";
import {
  ContactLinks,
  FollowupLine,
  localTime,
  useDuplicateHints,
} from "../inquiries/inquiryListExtras";

export type WorkflowConfig = {
  kind: WorkflowKind;
  title: string;
  createLabel?: string;
  renderCreate?: () => React.ReactNode;
  statuses: string[];
  fields: Field[];
  renderSummary?: (record: RaRecord) => React.ReactNode;
  renderDetail?: (
    record: RaRecord,
    profile: React.ReactNode,
  ) => React.ReactNode;
  extraTabs?: {
    title: string;
    fields?: Field[];
    render?: (record: RaRecord) => React.ReactNode;
  }[];
};

function FollowupCells({
  record,
  kind,
}: {
  record: RaRecord;
  kind: "inquiry" | "outbound";
}) {
  const { data, error } = useRelated(
    kind === "inquiry"
      ? "romiku_website_inquiry_followups"
      : "romiku_outbound_followups",
    kind === "inquiry" ? "inquiry_id" : "outbound_company_id",
    record.id,
  );
  if (!data)
    return (
      <td
        colSpan={kind === "inquiry" ? 1 : prospecting ? 2 : 4}
        className="p-3 text-xs"
      >
        {error ? "无法加载跟进数据" : "正在加载…"}
      </td>
    );
  const state = deriveFollowupState(data as Followup[], record.status);
  if (kind === "inquiry")
    return (
      <td className="p-3">
        <FollowupLine
          next={state.next_follow_up_at}
          count={state.follow_up_count}
          overdue={state.overdue}
        />
      </td>
    );
  if (prospecting) {
    const stamp = (date?: string | null) =>
      date ? (
        <time className="whitespace-nowrap">
          {new Date(date).toLocaleDateString("zh-CN")}
          <br />
          {new Date(date).toLocaleTimeString("zh-CN", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
          })}
        </time>
      ) : (
        "—"
      );
    return (
      <>
        <td className="p-3">
          {stamp(state.last_contact_at)}
          <small className="block text-muted-foreground">
            共 {state.follow_up_count} 次
          </small>
        </td>
        <td className="p-3">
          {stamp(state.next_follow_up_at)}
          {state.overdue && (
            <small className="block text-red-600">已逾期</small>
          )}
        </td>
      </>
    );
  }
  return (
    <>
      <td className="p-3">{formatDate(state.last_contact_at)}</td>
      <td className="p-3">{formatDate(state.next_follow_up_at)}</td>
      <td className="p-3">{state.follow_up_count}</td>
      <td className="p-3">{state.overdue ? "已逾期" : "—"}</td>
    </>
  );
}
function ContactCell({
  record,
  kind,
}: {
  record: RaRecord;
  kind: "outbound" | "customer";
}) {
  const {
    data = [],
    error,
    isPending,
  } = useRelated(
    kind === "outbound"
      ? "romiku_outbound_contacts"
      : "romiku_customer_contacts",
    kind === "outbound" ? "outbound_company_id" : "formal_customer_id",
    record.id,
  );
  const primary =
    data.find((contact) => contact.is_primary && contact.is_active !== false) ||
    data.find((contact) => contact.is_active !== false);
  return (
    <td className="p-3">
      {isPending ? (
        "正在加载…"
      ) : error ? (
        "无法加载联系人"
      ) : (
        <>
          {primary?.name || "—"}
          {data.length > 1 && ` (+${data.length - 1})`}
          <div className="text-muted-foreground text-xs">
            {primary?.whatsapp}
          </div>
        </>
      )}
    </td>
  );
}
const TradeDetail = lazy(() => import("./intel/LinkedTrade"));
const TradeSummary = lazy(() =>
  import("./intel/LinkedTrade").then((m) => ({ default: m.Summary })),
);
const prospecting =
  import.meta.env.VITE_DEPLOYMENT_ENV === "production" ||
  import.meta.env.VITE_DEPLOYMENT_ENV === "preview";
export function WorkflowPage({
  config,
  viewSelector,
}: {
  config: WorkflowConfig;
  viewSelector?: React.ReactNode;
}) {
  const [params, setParams] = useSearchParams();
  const selected = params.get("record");
  const list = useListParams(
    config.kind === "inquiry"
      ? { field: "submitted_at", order: "DESC" }
      : prospecting && config.kind === "outbound"
        ? { field: "created_at", order: "DESC" }
        : { field: "name", order: "ASC" },
  );
  const { page, status, setPage } = list;
  const committedSearch = list.search;
  const [searchInput, setSearchInput] = useState(committedSearch);
  const resource = workflowResources[config.kind];
  const nameKey = config.kind === "inquiry" ? "customer_name" : "name";
  const ordinary = useGetList(
    resource,
    {
      pagination: { page, perPage: 25 },
      sort: list.sort,
      filter: {
        ...(status ? { status } : {}),
        ...(config.kind === "customer" && committedSearch
          ? { [`${nameKey}@ilike`]: `%${committedSearch}%` }
          : {}),
      },
    },
    {
      enabled: config.kind === "customer" || !committedSearch,
      ...(config.kind === "inquiry"
        ? { refetchOnWindowFocus: "always" as const, retry: false }
        : {}),
    },
  );
  const kind =
    config.kind === "inquiry"
      ? "website_inquiry"
      : config.kind === "outbound"
        ? "outbound"
        : "formal_customer";
  const searched = useModuleSearch(
    kind,
    resource,
    config.kind === "customer" ? "" : committedSearch,
    page,
    status ? { status } : {},
    config.kind === "inquiry" ? { refetchOnWindowFocus: "always" } : {},
  );
  const activeQuery = searched.active
    ? { ...searched, total: searched.group?.total_count }
    : ordinary;
  const data = useRetainedRows(activeQuery.data);
  const {
    total,
    isPending,
    error,
    refetch,
    dataUpdatedAt,
    isFetchedAfterMount,
    isFetching,
  } = activeQuery;
  const freshness = useInquiryFreshness(
    config.kind === "inquiry",
    { refetch, dataUpdatedAt, isFetchedAfterMount, isFetching, error },
    page > 1 || !!status || !!committedSearch,
    page === 1 ? String(data[0]?.id || "") : "",
    (key) => {
      if (searched.active)
        return (
          key[0] === "romiku-search" &&
          key[1] === kind &&
          key[2] === committedSearch &&
          key[3] === page &&
          key[4] === status
        );
      const args = key[2] as
        | {
            pagination?: { page: number; perPage: number };
            filter?: Record<string, string>;
          }
        | undefined;
      return (
        key[0] === resource &&
        key[1] === "getList" &&
        args?.pagination?.page === page &&
        args.pagination.perPage === 25 &&
        (args.filter?.status || "") === status
      );
    },
  );
  const selection = usePageSelection(
    data,
    JSON.stringify([kind, page, committedSearch, status]),
    page,
    total,
    isPending || !!error,
    setPage,
  );
  const duplicates = useDuplicateHints(config.kind === "inquiry" ? data : []);
  const provider = useDataProvider();
  const owners = useQuery({
    queryKey: ["romiku-owners"],
    queryFn: () => readRelated(provider, "sales", {}),
  });
  const open = (id: string | null, trade = false) => {
    const next = new URLSearchParams(params);
    next.delete("customerTab");
    if (trade) next.set("customerTab", "采购情报");
    if (id) next.set("record", id);
    else next.delete("record");
    setParams(next);
  };
  return (
    <section className="ds-page ds-workflow space-y-4">
      <div className="ds-page-heading flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center flex-wrap gap-4">
          <h1 className="text-3xl font-semibold">{config.title}</h1>
          {viewSelector}
        </div>
        {config.createLabel && (
          <Button onClick={() => open("new")}>{config.createLabel}</Button>
        )}
      </div>
      <p className="text-muted-foreground text-sm">
        {config.kind === "inquiry"
          ? "每条网站提交均独立保存，原始信息只读。"
          : config.kind === "outbound"
            ? prospecting
              ? "手动新建或确认加入的公司会同步到跟进看板。报价和 PI 不会自动生成正式客户。"
              : "外贸开发记录与正式客户档案相互独立。"
            : "实际业务建立后，请手动创建客户档案。"}{" "}
        状态变更需手动操作。
      </p>
      <div
        className={`flex flex-wrap gap-3 ${config.kind === "inquiry" ? "romiku-inquiry-toolbar" : "ds-list-toolbar"}`}
      >
        {config.kind === "inquiry" && (
          <>
            <span className="inquiry-freshness self-center text-xs text-muted-foreground">
              最后刷新：
              {freshness.lastSuccess ? (
                <time dateTime={new Date(freshness.lastSuccess).toISOString()}>
                  {new Date(freshness.lastSuccess).toLocaleTimeString("zh-CN", {
                    hour12: false,
                  })}
                </time>
              ) : (
                "等待首次成功刷新"
              )}
              {isFetching ? " · 正在刷新…" : ""}
            </span>
            <Button
              className="inquiry-refresh"
              variant="outline"
              onClick={() => void freshness.refresh()}
            >
              刷新
            </Button>
            {freshness.newCount > 0 && (
              <span className="inquiry-new" role="status">
                有 {freshness.newCount} 条新询盘{" "}
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearchInput("");
                    list.update({
                      page: 1,
                      q: "",
                      ...(status !== freshness.latestStatus
                        ? { status: "" }
                        : {}),
                    });
                    void freshness.refresh();
                  }}
                >
                  查看最新
                </Button>
                <small>查看最新询盘（仅清除遮挡新记录的筛选）</small>
              </span>
            )}
          </>
        )}
        <SearchInput
          label="搜索"
          placeholder={
            prospecting && config.kind === "outbound"
              ? "搜索公司、联系人、产品或备注"
              : undefined
          }
          value={searchInput}
          onChange={setSearchInput}
          autoSubmitMs={config.kind === "inquiry" ? 500 : undefined}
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
          筛选状态{" "}
          <select
            aria-label="筛选状态"
            className="rounded border p-2"
            value={status}
            onChange={(event) => list.setStatus(event.target.value)}
          >
            <option value="">全部状态</option>
            {config.statuses.map((value) => (
              <option key={value} value={value}>
                {labelFor(value)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {kind === "formal_customer" ? (
        <CustomerActions
          ids={selection.ids}
          onDone={selection.clear}
          disabled={isPending || !!error}
        />
      ) : (
        <BulkActions
          kind={kind}
          ids={selection.ids}
          onDone={selection.clear}
          disabled={isPending || !!error}
        />
      )}
      {isPending && !data.length && <p>正在加载记录…</p>}
      {isFetching && !!data.length && <p role="status">搜索中…</p>}
      {error && (
        <div role="alert">
          {committedSearch
            ? "搜索失败，当前显示上次成功的数据。"
            : config.kind === "inquiry" && freshness.lastSuccess
              ? "刷新失败，当前显示上次成功的数据。"
              : "无法加载记录。"}{" "}
          <Button variant="outline" onClick={() => refetch()}>
            重试
          </Button>
        </div>
      )}
      <div className="ds-table-scroll overflow-x-auto rounded-md border">
        <table
          className={`w-full text-left text-sm ${prospecting && config.kind === "outbound" ? "follow-library" : ""} ${config.kind === "inquiry" ? "table-fixed" : ""}`}
        >
          {config.kind === "inquiry" && (
            <colgroup>
              {[40, "22%", "20%", "11%", 128, "8%", 150, 72, 92].map(
                (width, index) => (
                  <col key={index} style={{ width }} />
                ),
              )}
            </colgroup>
          )}
          <thead className="bg-muted">
            <tr>
              <th className="p-3">{selection.header}</th>
              {config.kind === "inquiry" &&
                (
                  [
                    ["询盘／客户", "document_number"],
                    ["联系方式", ""],
                    ["国家／地区", "country"],
                    ["状态", "status"],
                    ["负责人", ""],
                    ["跟进", "next_follow_up_at"],
                    ["提交时间", "submitted_at"],
                  ] as const
                ).map(([title, field]) => (
                  <th className="whitespace-nowrap p-3 font-medium" key={title}>
                    <SortHeader
                      field={field}
                      label={title}
                      sort={list.sort}
                      onSort={list.toggleSort}
                      disabled={!field || !!committedSearch}
                    />
                  </th>
                ))}
              {config.kind !== "inquiry" &&
                [
                  prospecting && config.kind === "outbound"
                    ? "公司 / 采购情报"
                    : "公司",
                  "国家／地区",
                  "主要联系人",
                  ...(config.kind === "outbound"
                    ? ["品牌", "采购品类", "价值等级"]
                    : []),
                  "状态",
                  "负责人",
                  ...(config.kind === "outbound"
                    ? prospecting
                      ? ["最近联系", "下次跟进"]
                      : ["最近联系", "下次跟进", "跟进次数", "到期状态"]
                    : []),
                ].map((title) => (
                  <th className="whitespace-nowrap p-3 font-medium" key={title}>
                    {title}
                  </th>
                ))}
              {
                <th
                  className={
                    config.kind === "inquiry" ? "whitespace-nowrap p-2" : "p-3"
                  }
                >
                  操作
                </th>
              }
            </tr>
          </thead>
          <tbody>
            {config.kind === "inquiry" &&
              data.map((record) => (
                <tr key={record.id} className="hover:bg-muted/50 border-t">
                  <td className="p-3">{selection.checkbox(record)}</td>
                  <td className="p-3">
                    <button
                      className="text-primary block w-full max-w-full text-left font-medium"
                      aria-label={[
                        record.document_number,
                        record.company,
                        record.customer_name,
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={() => open(String(record.id))}
                    >
                      <span
                        className="block truncate"
                        title={record.document_number}
                      >
                        {record.document_number}
                      </span>
                      <span
                        className="text-muted-foreground block truncate text-xs"
                        title={[record.company, record.customer_name]
                          .filter(Boolean)
                          .join(" · ")}
                      >
                        {[
                          ...new Set(
                            [record.company, record.customer_name].filter(
                              Boolean,
                            ),
                          ),
                        ].join(" · ")}
                      </span>
                    </button>
                    {duplicates.has(String(record.id)) && (
                      <span
                        className="ds-tag mt-1"
                        data-tone="warn"
                        title={duplicates.get(String(record.id))}
                      >
                        ⚠ 可能重复
                      </span>
                    )}
                  </td>
                  <td className="min-w-0 p-3">
                    <ContactLinks record={record} />
                  </td>
                  <td className="p-3" title={record.country || undefined}>
                    <span className="block truncate">
                      {record.country || "—"}
                    </span>
                    {localTime(record.country) && (
                      <span className="text-muted-foreground block text-xs">
                        当地 {localTime(record.country)}
                      </span>
                    )}
                  </td>
                  <td className="p-3">
                    <InlineStatusSelect
                      resource={resource}
                      showAge
                      statusChangedAt={record.status_changed_at}
                      recordId={String(record.id)}
                      recordLabel={record.document_number}
                      status={record.status}
                      choices={statusOptions("website_inquiry")}
                      onUpdated={selection.clear}
                      formatError={errorMessage}
                    />
                  </td>
                  <td className="truncate p-3">
                    {record.owner_id
                      ? userDisplayName(
                          owners.data?.find(
                            (owner) => owner.user_id === record.owner_id,
                          ),
                        )
                      : "未分配"}
                  </td>
                  <FollowupCells record={record} kind="inquiry" />
                  <td
                    className="p-3 text-xs tabular-nums"
                    title={formatDate(record.submitted_at)}
                  >
                    {record.submitted_at
                      ? new Date(record.submitted_at).toLocaleDateString(
                          "zh-CN",
                        )
                      : "—"}
                  </td>
                  <td className="p-2">
                    <div className="flex items-center gap-1">
                      <Link
                        className="text-primary whitespace-nowrap text-xs hover:underline"
                        to={`/quotes/new?source=inquiry&sourceId=${encodeURIComponent(record.id)}`}
                      >
                        转报价
                      </Link>
                      <RecordDelete
                        kind="website_inquiry"
                        id={String(record.id)}
                        label={String(record.document_number || record.id)}
                        onDeleted={() => {
                          selection.clear();
                          if (data.length === 1 && page > 1) setPage(page - 1);
                        }}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            {config.kind !== "inquiry" &&
              data.map((record) => (
                <tr key={record.id} className="hover:bg-muted/50 border-t">
                  <td className="p-3">{selection.checkbox(record)}</td>
                  <td className="p-3">
                    <div className="flex flex-col items-start gap-1">
                      <button
                        className={`text-primary max-w-full text-left font-medium ${config.kind === "inquiry" ? "block w-full" : "underline underline-offset-4"}`}
                        aria-label={
                          config.kind === "inquiry"
                            ? [
                                record.document_number,
                                record.company,
                                record.customer_name,
                              ]
                                .filter(Boolean)
                                .join(" ")
                            : undefined
                        }
                        onClick={() => open(String(record.id))}
                      >
                        {config.kind === "inquiry" ? (
                          <>
                            <span
                              className="block truncate"
                              title={record.document_number}
                            >
                              {record.document_number}
                            </span>
                            <span
                              className="text-muted-foreground block truncate text-xs"
                              title={[record.company, record.customer_name]
                                .filter(Boolean)
                                .join(" · ")}
                            >
                              {[
                                ...new Set(
                                  [record.company, record.customer_name].filter(
                                    Boolean,
                                  ),
                                ),
                              ].join(" · ")}
                            </span>
                          </>
                        ) : (
                          record.name
                        )}
                      </button>
                      {prospecting &&
                      config.kind === "outbound" &&
                      record.business_intelligence?.preview_follow_v1 ? (
                        <Suspense fallback={null}>
                          <TradeSummary
                            record={record}
                            open={() => open(String(record.id), true)}
                          />
                        </Suspense>
                      ) : (
                        prospecting &&
                        config.kind === "outbound" && (
                          <small className="text-muted-foreground text-xs">
                            尚未关联进口记录
                          </small>
                        )
                      )}
                      {config.kind === "outbound" && record.website && (
                        <a
                          href={normalizeUrl(record.website) ?? undefined}
                          target="_blank"
                          rel="noreferrer"
                          className="text-muted-foreground max-w-64 truncate text-xs underline"
                        >
                          {record.website}
                        </a>
                      )}
                    </div>
                  </td>
                  <td
                    className={
                      config.kind === "inquiry" ? "truncate p-3" : "p-3"
                    }
                    title={record.country || undefined}
                  >
                    {record.country || "—"}
                  </td>
                  {config.kind === "inquiry" ? (
                    <>
                      <td
                        className="p-3 text-xs"
                        title={formatDate(record.submitted_at)}
                      >
                        {record.submitted_at
                          ? new Date(record.submitted_at).toLocaleDateString(
                              "zh-CN",
                            )
                          : "—"}
                      </td>
                      <td className="min-w-0 p-3">
                        {record.email && (
                          <div className="truncate" title={record.email}>
                            {record.email}
                          </div>
                        )}
                        {record.whatsapp && (
                          <div
                            className="truncate text-xs text-muted-foreground"
                            title={`WhatsApp: ${record.whatsapp}`}
                          >
                            WhatsApp: {record.whatsapp}
                          </div>
                        )}
                        {!record.email && !record.whatsapp && "—"}
                      </td>
                    </>
                  ) : (
                    <ContactCell record={record} kind={config.kind} />
                  )}
                  {config.kind === "outbound" && (
                    <>
                      <td className="p-3">
                        {record.brand_name || (prospecting ? "—" : "")}
                      </td>
                      <td className="p-3">
                        {record.purchasing_categories?.join(", ")}
                      </td>
                      <td className="p-3">
                        {record.grade || (prospecting ? "—" : "")}
                      </td>
                    </>
                  )}
                  <td className="p-3">
                    {config.kind === "inquiry" ? (
                      <InlineStatusSelect
                        resource={resource}
                        showAge
                        statusChangedAt={record.status_changed_at}
                        recordId={String(record.id)}
                        recordLabel={record.document_number}
                        status={record.status}
                        choices={statusOptions("website_inquiry")}
                        onUpdated={selection.clear}
                        formatError={errorMessage}
                      />
                    ) : (
                      relationshipStatusLabel(record.status)
                    )}
                  </td>
                  <td
                    className={
                      config.kind === "inquiry" ? "truncate p-3" : "p-3"
                    }
                  >
                    {record.owner_id
                      ? userDisplayName(
                          owners.data?.find(
                            (owner) => owner.user_id === record.owner_id,
                          ),
                        )
                      : "未分配"}
                  </td>
                  {config.kind !== "customer" && (
                    <FollowupCells record={record} kind={config.kind} />
                  )}
                  {config.kind === "customer" ? (
                    <td className="p-3">
                      <CustomerActions
                        ids={[String(record.id)]}
                        record={record}
                        onView={() => {
                          open(String(record.id));
                        }}
                        onEdit={() => {
                          const next = new URLSearchParams(params);
                          next.set("record", String(record.id));
                          next.set("customerTab", "客户资料");
                          setParams(next);
                        }}
                        onDone={selection.clear}
                      />
                    </td>
                  ) : (
                    <td className={config.kind === "inquiry" ? "p-2" : "p-3"}>
                      <RecordDelete
                        kind={
                          config.kind === "inquiry"
                            ? "website_inquiry"
                            : "outbound"
                        }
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
                  )}
                </tr>
              ))}
          </tbody>
        </table>
        {!isPending && !error && data.length === 0 && (
          <p className="p-6 text-center text-sm">未找到记录。</p>
        )}
      </div>
      <div className="ds-pagination flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          disabled={page === 1}
          onClick={() => setPage(page - 1)}
        >
          上一页
        </Button>
        <span>
          第 {page} 页{total !== undefined && ` · 共 ${total} 条记录`}
        </span>
        <Button
          variant="outline"
          disabled={total !== undefined ? page * 25 >= total : data.length < 25}
          onClick={() => setPage(page + 1)}
        >
          下一页
        </Button>
      </div>
      <Sheet
        open={!!selected}
        onOpenChange={(isOpen) => {
          if (!isOpen) open(null);
        }}
      >
        <SheetContent
          className={`ds-detail-drawer w-full overflow-y-auto ${config.kind === "customer" ? "sm:max-w-5xl" : "sm:max-w-3xl"}`}
        >
          <SheetHeader>
            <SheetTitle>
              {selected === "new" ? config.createLabel : config.title}
            </SheetTitle>
            <SheetDescription>
              手动更新会保留每条记录的身份和历史。
            </SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-8">
            {selected && (
              <WorkflowDrawer
                key={selected}
                config={config}
                id={selected}
                onCreated={open}
                onDeleted={() => {
                  selection.clear();
                  open(null);
                  if (data.length === 1 && page > 1) setPage(page - 1);
                }}
              />
            )}
          </div>
        </SheetContent>
      </Sheet>
    </section>
  );
}

function WorkflowDrawer({
  config,
  id,
  onCreated,
  onDeleted,
}: {
  config: WorkflowConfig;
  id: string;
  onCreated: (id: string) => void;
  onDeleted: () => void;
}) {
  const { data, isPending, error } = useGetOne(
    workflowResources[config.kind],
    { id },
    { enabled: id !== "new" },
  );
  if (id === "new" && config.renderCreate) return config.renderCreate();
  if (id === "new")
    return config.createLabel ? (
      <RecordEditor
        config={config}
        onCreated={onCreated}
        onDeleted={onDeleted}
      />
    ) : (
      <p>网站询盘会从网站自动进入。</p>
    );
  if (isPending) return <p>正在加载记录…</p>;
  if (error || !data) return <p role="alert">无法加载此记录。</p>;
  const profile = (
    <RecordEditor
      config={config}
      record={data}
      onCreated={onCreated}
      onDeleted={onDeleted}
    />
  );
  return config.renderDetail ? config.renderDetail(data, profile) : profile;
}
const editorValues = (
  record: RaRecord | undefined,
  config: WorkflowConfig,
): Values =>
  record
    ? {
        ...record,
        purchasing_categories: record.purchasing_categories?.join(", "),
      }
    : { status: config.statuses[0] };
const editorSignature = (values: Values, config: WorkflowConfig) => {
  const fields = [
    ...config.fields,
    ...(config.extraTabs?.flatMap((tab) => tab.fields ?? []) ?? []),
  ];
  let comparable = values;
  for (const field of fields) {
    if (field.type === "checkbox")
      comparable = setValue(
        comparable,
        field.key,
        Boolean(valueAt(values, field.key)),
      );
  }
  if (config.kind === "outbound")
    comparable = {
      ...comparable,
      purchasing_categories: String(values.purchasing_categories ?? "")
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean),
    };
  return editableSignature(
    comparable,
    fields.map((field) => field.key),
  );
};

function RecordEditor({
  config,
  record,
  onCreated,
  onDeleted,
}: {
  config: WorkflowConfig;
  record?: RaRecord;
  onCreated: (id: string) => void;
  onDeleted: () => void;
}) {
  const provider = useDataProvider();
  const refresh = useRefresh();
  const cache = useQueryClient();
  const [values, setValues] = useState<Values>(() =>
    editorValues(record, config),
  );
  const [baseline, setBaseline] = useState<Values>(() =>
    editorValues(record, config),
  );
  const dirty =
    editorSignature(values, config) !== editorSignature(baseline, config);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useAppDraft(dirty);
  useEffect(() => {
    if (record && !dirtyRef.current) {
      const next = editorValues(record, config);
      setValues(next);
      setBaseline(next);
    }
  }, [record, config]);
  const editValues = (next: Values) => setValues(next);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [tabParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(
    prospecting &&
      config.kind === "outbound" &&
      record &&
      tabParams.get("customerTab") === "采购情报"
      ? "采购情报"
      : "档案",
  );
  const editingRecord =
    activeTab === "档案" ||
    config.extraTabs?.some((tab) => tab.title === activeTab && tab.fields);
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      const write = { ...values };
      if (config.kind === "outbound")
        write.purchasing_categories = String(values.purchasing_categories || "")
          .split(",")
          .map((part) => part.trim())
          .filter(Boolean);
      const result = await saveWorkflowRecord(
        provider,
        config.kind,
        write,
        record,
      );
      refresh();
      if (config.kind !== "customer") await cache.invalidateQueries();
      setBaseline(values);
      setMessage("记录已保存。");
      if (!record) onCreated(String(result.data.id));
    } catch (cause) {
      setFailed(true);
      setMessage(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
      {record && (
        <div className="flex items-center gap-2">
          <Button asChild variant="outline">
            <Link
              to={`/quotes/new?source=${config.kind}&sourceId=${encodeURIComponent(record.id)}`}
            >
              {config.kind === "inquiry" ? "创建报价单" : "新建报价单"}
            </Link>
          </Button>
          {config.kind === "outbound" && (
            <RecordDelete
              kind="outbound"
              id={String(record.id)}
              label={String(record.name)}
              onDeleted={onDeleted}
              disabled={busy}
            />
          )}
        </div>
      )}
      {record && config.kind === "inquiry" && (
        <InquiryQuoteLinks inquiryId={String(record.id)} />
      )}
      <TabsList className="h-auto flex-wrap justify-start">
        <TabsTrigger value="档案">档案</TabsTrigger>
        {prospecting && record && config.kind === "outbound" && (
          <TabsTrigger value="采购情报">采购情报</TabsTrigger>
        )}
        {config.extraTabs?.map((tab) => (
          <TabsTrigger key={tab.title} value={tab.title}>
            {tab.title}
          </TabsTrigger>
        ))}
        {record && config.kind !== "inquiry" && (
          <TabsTrigger value="联系人">联系人</TabsTrigger>
        )}
        {record && config.kind !== "customer" && (
          <TabsTrigger value="跟进">跟进</TabsTrigger>
        )}
      </TabsList>
      {prospecting && record && config.kind === "outbound" && (
        <TabsContent value="采购情报">
          <Suspense fallback={<p>正在读取采购情报…</p>}>
            <TradeDetail record={record} />
          </Suspense>
        </TabsContent>
      )}
      <form onSubmit={submit} className="space-y-4" hidden={!editingRecord}>
        <TabsContent value="档案" className="space-y-4">
          {record && config.renderSummary?.(record)}
          <WorkflowFields
            fields={config.fields}
            values={values}
            onChange={editValues}
          />
          {config.kind === "customer" && (
            <p className="text-muted-foreground text-sm">
              来源关联仅用于查看历史；关联不会移动、合并或转换来源记录。
            </p>
          )}
        </TabsContent>
        {config.extraTabs
          ?.filter((tab) => tab.fields)
          .map((tab) => (
            <TabsContent key={tab.title} value={tab.title}>
              <WorkflowFields
                fields={tab.fields!}
                values={values}
                onChange={editValues}
              />
            </TabsContent>
          ))}
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={busy}>
            {busy ? "正在保存…" : "保存记录"}
          </Button>
          {message && <p role={failed ? "alert" : "status"}>{message}</p>}
        </div>
      </form>
      {config.extraTabs
        ?.filter((tab) => tab.render)
        .map((tab) => (
          <TabsContent key={tab.title} value={tab.title}>
            {record ? tab.render?.(record) : <p>请先保存此记录。</p>}
          </TabsContent>
        ))}
      {record && config.kind !== "inquiry" && (
        <TabsContent value="联系人">
          <Contacts kind={config.kind} id={record.id} />
        </TabsContent>
      )}
      {record && config.kind !== "customer" && (
        <TabsContent value="跟进">
          <Followups kind={config.kind} id={record.id} />
        </TabsContent>
      )}
      {record && config.kind !== "customer" && (
        <StatusHistoryPanel
          resourceType={
            config.kind === "inquiry" ? "website_inquiry" : "outbound"
          }
          resourceId={String(record.id)}
        />
      )}
    </Tabs>
  );
}
