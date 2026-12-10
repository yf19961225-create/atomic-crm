import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { useDataProvider, useGetList, type RaRecord } from "ra-core";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { saveDocumentAtomically } from "../commercial/atomicDocumentSave";
import type { CommercialItem } from "../commercial/commercialLineItems";
import { localizedProductText } from "../commercial/productLanguage";
import { errorMessage } from "../outbound/RelatedRecords";
import { quoteStatusLabel } from "../commercialLabels";
import { statusTone } from "../shared/statusTone";
import {
  daysBetween,
  formatMoney,
  shanghaiDay,
  shanghaiToday,
  shortDay,
} from "../shared/displayFormat";
import { quoteHeaderWrite } from "./quoteWorkflow";
import {
  LOW_MARGIN_PERCENT,
  costInQuoteCurrency,
  marginPercent,
  nextVersionName,
  type ReferenceCost,
} from "./quoteMargin";

const inList = (values: unknown[]) =>
  `(${[...new Set(values.map(String))]
    .map((value) => `"${value.replaceAll('"', '\\"')}"`)
    .join(",")})`;

const productName = (item: CommercialItem) => {
  const name = (item.product_snapshot as Record<string, unknown> | undefined)
    ?.name;
  return typeof name === "string" ? name : localizedProductText(name, "zh");
};

type PricePoint = { price: number; currency: string; date: string };
type CostData = {
  costs: Record<string, ReferenceCost>;
  customerPrices: Record<string, PricePoint>;
  dealPrices: Record<string, PricePoint[]>;
};

/**
 * Read-only lookups for the quote's private columns: the preferred
 * supplier's current reference cost per SKU, the last price quoted to the
 * same customer, and the latest order (deal) prices. Never writes anything.
 */
function useQuoteCostData(record: RaRecord, skus: string[]) {
  const provider = useDataProvider();
  const key = [...new Set(skus)].sort();
  return useQuery<CostData>({
    queryKey: ["quote-cost-data", record.id, record.formal_customer_id, key],
    enabled: key.length > 0,
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const all = { page: 1, perPage: 500 };
      const suppliers = await provider.getList("romiku_product_suppliers", {
        filter: { "sku@in": inList(key), active: true },
        pagination: all,
        sort: { field: "preferred", order: "DESC" },
      });
      const supplierBySku = new Map<string, RaRecord>();
      for (const row of suppliers.data) {
        const current = supplierBySku.get(row.sku);
        if (!current || (row.preferred && !current.preferred))
          supplierBySku.set(row.sku, row);
      }
      const costRows = supplierBySku.size
        ? (
            await provider.getList("romiku_current_reference_cost", {
              filter: {
                "product_supplier_id@in": inList(
                  [...supplierBySku.values()].map((row) => row.id),
                ),
              },
              pagination: all,
              sort: { field: "effective_date", order: "DESC" },
            })
          ).data
        : [];
      const costs: CostData["costs"] = {};
      for (const [sku, supplier] of supplierBySku) {
        const rows = costRows.filter(
          (row) => row.product_supplier_id === supplier.id,
        );
        const row = rows.find((r) => r.currency === "CNY") ?? rows[0];
        if (row)
          costs[sku] = {
            cost: Number(row.cost),
            currency: String(row.currency),
          };
      }

      const customerPrices: CostData["customerPrices"] = {};
      if (record.formal_customer_id) {
        const quotes = await provider.getList("romiku_quotes", {
          filter: { formal_customer_id: record.formal_customer_id },
          pagination: { page: 1, perPage: 50 },
          sort: { field: "document_date", order: "DESC" },
        });
        const others = quotes.data.filter((q) => q.id !== record.id);
        if (others.length) {
          const items = await provider.getList("romiku_quote_items", {
            filter: {
              "quote_id@in": inList(others.map((q) => q.id)),
              "sku@in": inList(key),
            },
            pagination: all,
            sort: { field: "created_at", order: "DESC" },
          });
          for (const quote of others)
            for (const item of items.data.filter(
              (i) => i.quote_id === quote.id,
            ))
              customerPrices[item.sku] ??= {
                price: Number(item.unit_price),
                currency: String(quote.currency),
                date: String(quote.document_date ?? ""),
              };
        }
      }

      const dealPrices: CostData["dealPrices"] = {};
      const orderItems = await provider.getList("romiku_order_items", {
        filter: { "sku@in": inList(key) },
        pagination: { page: 1, perPage: 200 },
        sort: { field: "created_at", order: "DESC" },
      });
      if (orderItems.data.length) {
        const orders = await provider.getMany("romiku_orders", {
          ids: [...new Set(orderItems.data.map((i) => i.order_id))],
        });
        const byId = new Map(orders.data.map((o) => [o.id, o]));
        for (const item of orderItems.data) {
          const order = byId.get(item.order_id);
          if (
            !order ||
            order.status === "voided" ||
            order.status === "cancelled"
          )
            continue;
          const list = (dealPrices[item.sku] ??= []);
          if (list.length < 3)
            list.push({
              price: Number(item.unit_price),
              currency: String(order.currency),
              date: String(order.document_date ?? ""),
            });
        }
      }
      return { costs, customerPrices, dealPrices };
    },
  });
}

function priceHint(sku: string, data: CostData | undefined) {
  const parts: string[] = [];
  const last = data?.customerPrices[sku];
  if (last)
    parts.push(
      `上次报给该客户 ${formatMoney(last.currency, last.price)}（${last.date.slice(0, 7)}）`,
    );
  const deals = data?.dealPrices[sku];
  if (deals?.length)
    parts.push(
      `近 ${deals.length} 次成交价 ${deals[0].currency} ${deals
        .map((d) => d.price.toFixed(2))
        .join(" / ")}`,
    );
  return parts.join(" · ");
}

export type QuoteMarginSummary = {
  margin: number | null;
  ready: boolean;
};

export function useQuoteMargins(record: RaRecord, items: CommercialItem[]) {
  const cost = useQuoteCostData(
    record,
    items.map((i) => String(i.sku ?? "")).filter(Boolean),
  );
  const currency = String(record.currency || "USD");
  const rows = items.map((item) => {
    const reference = cost.data?.costs[String(item.sku)];
    const unitCost = reference
      ? costInQuoteCurrency(reference, currency, record.usd_cny_rate)
      : null;
    return {
      item,
      reference,
      unitCost,
      margin: marginPercent(item.unit_price, unitCost),
      hint: priceHint(String(item.sku), cost.data),
    };
  });
  const priced = rows.filter((row) => row.unitCost !== null);
  const revenue = priced.reduce(
    (sum, row) => sum + Number(row.item.unit_price) * Number(row.item.quantity),
    0,
  );
  const costTotal = priced.reduce(
    (sum, row) => sum + (row.unitCost ?? 0) * Number(row.item.quantity),
    0,
  );
  const margin =
    priced.length && revenue > 0
      ? ((revenue - costTotal) / revenue) * 100
      : null;
  return { rows, margin, query: cost, complete: priced.length === rows.length };
}

/**
 * Private cost and margin per line. Shown only inside the app: the export
 * model never reads it, so exported quotes carry no cost information.
 */
export function QuoteMarginPanel({
  margins,
  currency,
}: {
  margins: ReturnType<typeof useQuoteMargins>;
  currency: string;
}) {
  if (!margins.rows.length) return null;
  return (
    <section
      aria-label="成本与毛利"
      className="rounded-xl border bg-card"
      data-quote-margins
    >
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <h2 className="text-base font-semibold">成本与毛利</h2>
        <span className="ds-tag">仅自己可见 · 导出时不带</span>
        {margins.query.isFetching && (
          <span className="text-muted-foreground text-xs">正在读取成本…</span>
        )}
        {margins.query.error && (
          <span role="alert" className="text-destructive text-xs">
            成本读取失败
          </span>
        )}
      </div>
      <div className="overflow-x-auto">
        {/* Grid rather than <table>: keeps this private panel apart from the
            editable line-item table. */}
        <div
          role="table"
          aria-label="成本与毛利明细"
          className="min-w-[560px] text-sm"
        >
          <div
            role="row"
            className="grid grid-cols-[minmax(0,1fr)_80px_120px_120px_90px] bg-muted text-muted-foreground"
          >
            <span role="columnheader" className="p-2 font-medium">
              产品 / 货号
            </span>
            <span role="columnheader" className="p-2 text-right font-medium">
              报价数量
            </span>
            <span role="columnheader" className="p-2 text-right font-medium">
              报价单价
            </span>
            <span role="columnheader" className="p-2 text-right font-medium">
              参考成本
            </span>
            <span role="columnheader" className="p-2 text-right font-medium">
              毛利率
            </span>
          </div>
          {margins.rows.map(({ item, reference, margin, hint }, index) => {
            const low = margin !== null && margin < LOW_MARGIN_PERCENT;
            return (
              <div
                role="row"
                key={String(item.id ?? index)}
                className={`grid grid-cols-[minmax(0,1fr)_80px_120px_120px_90px] border-t ${low ? "bg-[#fff6f6]" : ""}`}
                data-low-margin={low ? "true" : undefined}
              >
                <span role="cell" className="p-2">
                  <span className="block font-medium">
                    {productName(item) || String(item.sku)}
                  </span>
                  <span className="text-muted-foreground block text-xs">
                    {String(item.sku)}
                  </span>
                  {hint && (
                    <span className="block text-xs text-primary">{hint}</span>
                  )}
                </span>
                <span role="cell" className="p-2 text-right tabular-nums">
                  {Number(item.quantity).toLocaleString("en-US")}
                </span>
                <span role="cell" className="p-2 text-right tabular-nums">
                  {formatMoney(currency, item.unit_price)}
                </span>
                <span
                  role="cell"
                  className="p-2 text-right tabular-nums text-muted-foreground"
                >
                  {reference
                    ? formatMoney(reference.currency, reference.cost)
                    : "—"}
                </span>
                <span
                  role="cell"
                  className={`p-2 text-right font-semibold tabular-nums ${low ? "text-destructive" : margin !== null ? "text-[#1d7a35]" : "text-muted-foreground"}`}
                >
                  {margin === null
                    ? reference
                      ? "缺汇率"
                      : "—"
                    : `${margin.toFixed(1)}%`}
                  {low && (
                    <span className="block text-xs font-normal">低于底线</span>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <p className="text-muted-foreground px-4 py-2 text-xs">
        毛利率低于 {LOW_MARGIN_PERCENT}%
        的行标红。成本取产品首选供应商的当前参考成本（只读，不会改动产品库）。
      </p>
    </section>
  );
}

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

export function QuoteValidity({
  validUntil,
  status,
  today = shanghaiToday(),
}: {
  validUntil: unknown;
  status: unknown;
  today?: string;
}) {
  const day = shanghaiDay(validUntil);
  if (!day) return <>—</>;
  const left = daysBetween(today, day);
  const settled = ["won", "invalid"].includes(String(status));
  return (
    <span className="inline-flex items-center gap-1.5">
      {shortDay(day, today)}
      {!settled &&
        (left >= 0 ? (
          <span className="ds-tag" data-tone={left <= 3 ? "warn" : undefined}>
            还剩 {left} 天
          </span>
        ) : (
          <span className="ds-tag" data-tone="danger">
            已过期
          </span>
        ))}
    </span>
  );
}

export function QuoteSummaryBar({
  record,
  title,
  total,
  margin,
  actions,
}: {
  record: RaRecord;
  title: string;
  total: number;
  margin: number | null;
  actions: ReactNode;
}) {
  const buyer = record.counterparty_snapshot as
    | Record<string, unknown>
    | undefined;
  const currency = String(record.currency || "USD");
  return (
    <div className="sticky top-0 z-10 grid gap-3 rounded-xl border bg-card p-4 md:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-semibold">{title}</h1>
          <span data-status-tone={statusTone(record.status)}>
            {quoteStatusLabel(record.status)}
          </span>
          <span className="text-muted-foreground">
            {[buyer?.name, buyer?.country].filter(Boolean).join(" · ")}
          </span>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <Fact label="报价合计">{formatMoney(currency, total)}</Fact>
          <Fact label="整单毛利">
            {margin === null ? (
              "—"
            ) : (
              <span
                className={
                  margin < LOW_MARGIN_PERCENT
                    ? "text-destructive"
                    : "text-[#1d7a35]"
                }
              >
                {margin.toFixed(1)}%
              </span>
            )}
          </Fact>
          {record.fx_enabled === true && record.usd_cny_rate && (
            <Fact label="汇率">1 USD = {String(record.usd_cny_rate)} CNY</Fact>
          )}
          <Fact label="有效期至">
            <QuoteValidity
              validUntil={record.valid_until}
              status={record.status}
            />
          </Fact>
        </div>
      </div>
      <div className="flex flex-wrap items-start gap-2">{actions}</div>
    </div>
  );
}

/** Inquiry → Quote → PI → Order. */
export function QuoteFlowChain({ record }: { record: RaRecord }) {
  const filter = { source_quote_id: record.id };
  const pagination = { page: 1, perPage: 1 };
  const sort = { field: "created_at", order: "DESC" as const };
  const pis = useGetList(
    "romiku_pis",
    { filter, pagination, sort },
    { retry: false },
  );
  const orders = useGetList(
    "romiku_orders",
    { filter, pagination, sort },
    { retry: false },
  );
  const chip = "rounded-full border px-2.5 py-0.5 no-underline";
  const done = `${chip} text-[#1d7a35]`;
  const todo = `${chip} border-dashed text-muted-foreground`;
  const step = (label: string, to: string | null, className: string) =>
    to ? (
      <Link to={to} className={className}>
        {label}
      </Link>
    ) : (
      <span className={className}>{label}</span>
    );
  const pi = pis.data?.[0];
  const order = orders.data?.[0];
  return (
    <nav
      aria-label="单据流程"
      className="flex flex-wrap items-center gap-1 text-sm"
    >
      {record.source_website_inquiry_id
        ? step(
            "✓ 询盘",
            `/website-inquiries?record=${encodeURIComponent(record.source_website_inquiry_id)}`,
            done,
          )
        : step("询盘（无）", null, todo)}
      <span className="text-muted-foreground">→</span>
      <span
        aria-current="step"
        className={`${chip} border-primary bg-accent font-semibold text-primary`}
      >
        ● 报价
      </span>
      <span className="text-muted-foreground">→</span>
      {pi
        ? step(`✓ PI ${pi.document_number ?? ""}`.trim(), `/pi/${pi.id}`, done)
        : step("PI（未开始）", null, todo)}
      <span className="text-muted-foreground">→</span>
      {order
        ? step(
            `✓ 订单 ${order.document_number ?? ""}`.trim(),
            `/orders/${order.id}`,
            done,
          )
        : step("订单（未开始）", null, todo)}
    </nav>
  );
}

/**
 * Creates a new, independent quote (V2, V3, …) from the saved quote: same
 * buyer, terms and lines. The original quote is left untouched.
 */
export function CopyQuoteVersionButton({
  record,
  items,
  disabled,
}: {
  record: RaRecord;
  items: CommercialItem[] | undefined;
  disabled?: boolean;
}) {
  const provider = useDataProvider();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function copy() {
    if (!items) return;
    setBusy(true);
    setError("");
    try {
      const {
        document_date: _date,
        follow_up_at: _followUp,
        due_at: _due,
        ...header
      } = quoteHeaderWrite({
        ...record,
        status: "pending_quote",
        document_name: nextVersionName(
          record.document_name || record.document_number,
        ),
      });
      const id = crypto.randomUUID();
      await saveDocumentAtomically(provider, {
        kind: "quote",
        documentId: id,
        expectedRevision: 0,
        header: {
          ...header,
          ...(record.source_website_inquiry_id
            ? { source_website_inquiry_id: record.source_website_inquiry_id }
            : {}),
          ...(record.outbound_company_id
            ? { outbound_company_id: record.outbound_company_id }
            : {}),
        },
        items: items.map(({ id: _id, ...item }) => item),
      });
      navigate(`/quotes/${id}`);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={disabled || busy || !items}
        onClick={() => void copy()}
      >
        {busy ? "正在复制…" : "复制为新版本"}
      </Button>
      {error && (
        <p role="alert" className="basis-full text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  );
}
