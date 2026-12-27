import { useIsMobile } from "@/hooks/use-mobile";
import {
  PhoneFields,
  PhoneProducts,
  type DocumentLine,
} from "../mobile/DocumentProducts";
import { normalizeSpecificationDisplay } from "../quotes/normalizeSpecificationDisplay";
import { RequestedQuantity } from "../quotes/RequestedQuantity";
import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type KeyboardEvent,
} from "react";
import {
  DragDropContext,
  Draggable,
  Droppable,
  type DraggableProvided,
} from "@hello-pangea/dnd";
import { useDataProvider, useEvent } from "ra-core";
import { Button } from "@/components/ui/button";
import {
  ProductLibraryLookup,
  snapshotsForSkus,
  type DocumentLanguage,
} from "./ProductLibraryLookup";
import { ProductSnapshotImage } from "../products/ProductSnapshotImage";
import { CommercialItemDrawer } from "./CommercialItemDrawer";
import {
  calculateQuoteUsdUnitPrice,
  parseQuoteSourceCnyUnitPrice,
  parseQuoteUsdUnitPrice,
} from "../quotes/quoteWorkflow";
import {
  commercialItemAdapter,
  clearProductIdentityForManualSku,
  cartonCbmFromPacking,
  newDraftCommercialItemId,
  lineAmount,
  quantityFromPacking,
  reorderCommercialItems,
  type CommercialDocumentKind,
  type CommercialItem,
} from "./commercialLineItems";
import {
  commercialDisplayRows,
  nextCommercialPosition,
  orderedCommercialItems,
  reorderVisibleCommercialItems,
} from "./commercialLineDisplay";

const MAX_PASTED_SKUS = 100;

// The horizontal scroller traps CSS sticky positioning. Move just the original
// header vertically so the table still owns column sizing and horizontal scroll.
function useCommercialTableLayout(phone: boolean) {
  const [stacked, setStacked] = useState(false);
  const ref = useRef<HTMLTableElement>(null);
  useLayoutEffect(() => {
    if (phone) return;
    const table = ref.current;
    const head = table?.tHead;
    if (!table || !head) return;
    const scroller = table.parentElement!;
    const editor = table.closest(".ds-order-editor");
    const banner = editor?.querySelector(".ds-document-banner");
    const update = () => {
      const bounds = table.getBoundingClientRect();
      const top = Math.max(0, banner?.getBoundingClientRect().bottom ?? 0);
      const limit = bounds.height - head.getBoundingClientRect().height;
      const offset = Math.min(top - bounds.top, limit);
      const pinned = offset > 0 && bounds.bottom > top;
      head.style.translate = pinned ? `0 ${offset}px` : "";
      head.toggleAttribute("data-pinned", pinned);
    };
    const measure = () => {
      const width = scroller.clientWidth;
      if (!width) return;
      // Leave space for numeric entry even with the optional customer SKU.
      setStacked(width < 620);
      scroller.toggleAttribute("data-overflow", table.offsetWidth > width);
      update();
    };
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    observer.observe(table);
    if (editor) observer.observe(editor);
    if (banner) observer.observe(banner);
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [phone]);
  return { tableRef: ref, stacked };
}

/** Line id -> 1-based row number of the first line with the same SKU. */
export function duplicateSkuRows(lines: CommercialItem[]) {
  const first = new Map<string, number>();
  const duplicates = new Map<string, number>();
  lines.forEach((line, index) => {
    const key = String(line.sku ?? "")
      .trim()
      .toUpperCase();
    if (!key || key === "MANUAL") return;
    const seen = first.get(key);
    if (seen === undefined) first.set(key, index + 1);
    else duplicates.set(String(line.id), seen);
  });
  return duplicates;
}

export function CommercialLineItemsTable({
  kind,
  documentId,
  items,
  currency,
  documentLanguage = "zh",
  onChanged,
  editable = true,
  onItemsChange,
  onAppendLines,
  onPasteBusy,
  onBlankRowsDirtyChange,
  quoteFxEnabled = false,
  quoteFxRate,
  websiteSourceQuote = false,
  orderCustomerCodeVisible = false,
  onOrderCustomerCodeVisibleChange,
  focusBlankOnEdit = false,
  phoneSettings,
  phoneSave,
}: {
  kind: CommercialDocumentKind;
  documentId: string;
  items: CommercialItem[];
  currency: string;
  documentLanguage?: DocumentLanguage;
  onChanged: () => Promise<unknown>;
  editable?: boolean;
  /** When supplied, edits stay in the document session until its Save. */
  onItemsChange?: (items: CommercialItem[]) => void;
  onAppendLines?: (lines: CommercialItem[]) => void;
  onPasteBusy?: (pending: boolean) => void;
  onBlankRowsDirtyChange?: (dirty: boolean) => void;
  quoteFxEnabled?: boolean;
  quoteFxRate?: unknown;
  websiteSourceQuote?: boolean;
  orderCustomerCodeVisible?: boolean;
  onOrderCustomerCodeVisibleChange?: (visible: boolean) => void;
  /** Put the cursor in the new-product SKU box as soon as editing starts. */
  focusBlankOnEdit?: boolean;
  phoneSettings?: React.ReactNode;
  phoneSave?: { run: () => void; disabled: boolean };
}) {
  const compactQuote = kind === "quote";
  const quoteFxActive = compactQuote && quoteFxEnabled;
  const orderTemplate = kind === "order";
  const provider = useDataProvider();
  const [localShowCustomerCode, setLocalShowCustomerCode] = useState(
    kind !== "quote" && items.some((item) => Boolean(item.customer_code)),
  );
  const showCustomerCode = orderTemplate
    ? orderCustomerCodeVisible
    : localShowCustomerCode;
  const [drawer, setDrawer] = useState<CommercialItem | null>(null);
  // Keep a Quote CBM as the user's raw decimal text until blur. Converting on
  // every keystroke turns the valid intermediate value "0." into "0" and
  // makes decimals such as 0.08 impossible to type reliably.
  const [quoteSpecificationDrafts, setQuoteSpecificationDrafts] = useState<
    Record<string, string>
  >({});
  const [quoteCbmDrafts, setQuoteCbmDrafts] = useState<Record<string, string>>(
    {},
  );
  const [quoteCnyDrafts, setQuoteCnyDrafts] = useState<Record<string, string>>(
    {},
  );
  const [quoteUsdDrafts, setQuoteUsdDrafts] = useState<Record<string, string>>(
    {},
  );
  const [commercialPriceDrafts, setCommercialPriceDrafts] = useState<
    Record<string, string>
  >({});
  useEffect(() => {
    if (!editable) setCommercialPriceDrafts({});
  }, [editable]);
  const [manualEntry, setManualEntry] = useState(false);
  const phone = useIsMobile();
  const [active, select] = useState<string | null>(null);
  const { tableRef, stacked: measuredStack } = useCommercialTableLayout(phone);
  const stacked = !phone && measuredStack;
  const [blankId, setBlankId] = useState(0);
  const blankSkuRef = useRef<HTMLInputElement | null>(null);
  // Only a committed entry or paste replaces the blank row. Reveal it before
  // focusing the product name so the browser doesn't jump on the next Enter.
  useLayoutEffect(() => {
    if (blankId === 0) return;
    blankSkuRef.current?.closest("tr")?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
  }, [blankId]);
  const nextPosition = () => nextCommercialPosition(items, []);
  const [focusTarget, setFocusTarget] = useState<string | null>(null);
  const pendingFocus = useRef<string | null>(null);
  const rowSkuRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const rowNameRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const adapter = commercialItemAdapter(kind);
  const visibleRows = commercialDisplayRows(
    items,
    editable ? [{ id: blankId, position: nextPosition() }] : [],
  );
  const orderedItems = orderedCommercialItems(items);
  useEffect(() => {
    if (!focusTarget) return;
    if (phone) {
      const target = focusTarget === "blank" ? null : focusTarget.slice(5);
      if (active !== target) {
        select(target);
        return;
      }
    }
    const element =
      focusTarget === "blank"
        ? blankSkuRef.current
        : focusTarget.startsWith("name:")
          ? rowNameRefs.current[focusTarget.slice(5)]
          : rowSkuRefs.current[focusTarget.slice(5)];
    if (!element) return;
    element.focus();
    pendingFocus.current = null;
    setFocusTarget(null);
  }, [focusTarget, blankId, items, phone, active]);
  const requestFocus = (target: string) => {
    pendingFocus.current = target;
    setFocusTarget(target);
  };
  useEffect(() => {
    if (editable && focusBlankOnEdit) requestFocus("blank");
  }, [editable, focusBlankOnEdit]);
  const [pasteStatus, setPasteStatus] = useState("");
  const duplicateOf = duplicateSkuRows(orderedItems);
  const isEntryKey = useEvent((event: KeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return false;
    if (event.repeat || pendingFocus.current) {
      event.preventDefault();
      return false;
    }
    return true;
  });
  const totals = useMemo(
    () =>
      items.reduce(
        (sum, item) => ({
          cartons:
            sum.cartons +
            Number(
              (item.packing_snapshot as Record<string, unknown>)?.cartons || 0,
            ),
          quantity: sum.quantity + Number(item.quantity || 0),
          subtotal: sum.subtotal + lineAmount(item.quantity, item.unit_price),
        }),
        { cartons: 0, quantity: 0, subtotal: 0 },
      ),
    [items],
  );
  const save = useEvent(
    async (item: CommercialItem, data: Record<string, unknown>) => {
      if (onItemsChange) {
        onItemsChange(
          items.map((candidate) =>
            candidate.id === item.id ? { ...candidate, ...data } : candidate,
          ),
        );
        return;
      }
      await provider.update(adapter.resource, {
        id: item.id,
        data,
        previousData: item,
      });
      await onChanged();
    },
  );
  const createDraft = async (
    data: Record<string, unknown>,
    focus?: "name" | "blank",
  ) => {
    const line = {
      sku: "MANUAL",
      quantity: 1,
      unit_price: 0,
      unit_price_entered: false,
      product_snapshot: {},
      packing_snapshot: {},
      position: nextPosition(),
      ...data,
    };
    let id;
    if (onItemsChange) {
      id = newDraftCommercialItemId();
      if (onAppendLines) onAppendLines([{ ...line, id }]);
      else onItemsChange([...items, { ...line, id }]);
    } else {
      const created = await provider.create(adapter.resource, {
        data: { ...line, [adapter.parentKey]: documentId },
      });
      id = created.data.id;
      await onChanged();
    }
    onBlankRowsDirtyChange?.(false);
    setBlankId((current) => current + 1);
    if (focus) requestFocus(focus === "name" ? `name:${id}` : "blank");
  };
  // Keep the head until it succeeds or is explicitly skipped. Newer pastes
  // must never overtake a slow lookup or overwrite edits in the same session.
  const queue = useRef<string[][]>([]);
  const running = useRef(false);
  const [failedBatch, setFailedBatch] = useState<string[] | null>(null);
  const processQueue = async (skip = false) => {
    if (running.current) return;
    running.current = true;
    setFailedBatch(null);
    if (skip) {
      queue.current.shift();
      setPasteStatus("已取消本批添加。");
    }
    try {
      while (queue.current.length) {
        const batch = queue.current[0];
        try {
          await pasteBatch(batch);
        } catch {
          setPasteStatus("");
          setFailedBatch(batch);
          return;
        }
        queue.current.shift();
      }
      onPasteBusy?.(false);
    } finally {
      running.current = false;
    }
  };
  const addPastedSkus = (skus: string[]) => {
    queue.current.push(skus);
    onPasteBusy?.(true);
    if (queue.current.length === 1) void processQueue();
  };
  const pasteBatch = async (skus: string[]) => {
    const wanted = skus.slice(0, MAX_PASTED_SKUS);
    setPasteStatus(`正在添加 ${wanted.length} 个货号…`);
    const snapshots = await snapshotsForSkus(wanted, {
      includeSpecification: !orderTemplate,
      documentLanguage,
      capturePacking: true,
    });
    const first = nextPosition();
    const lines = snapshots.map((snapshot, index) => ({
      quantity: 1,
      unit_price: 0,
      unit_price_entered: false,
      product_snapshot: {},
      packing_snapshot: {},
      ...snapshot,
      position: first + index,
    }));
    try {
      if (onAppendLines) {
        onAppendLines(
          lines.map((line) => ({ ...line, id: newDraftCommercialItemId() })),
        );
      } else if (onItemsChange) {
        onItemsChange([
          ...items,
          ...lines.map((line) => ({ ...line, id: newDraftCommercialItemId() })),
        ]);
      } else {
        for (const line of lines)
          await provider.create(adapter.resource, {
            data: { ...line, [adapter.parentKey]: documentId },
          });
        await onChanged();
      }
    } catch {
      setPasteStatus("粘贴的货号没有全部加进去，请刷新后检查。");
      return;
    }
    onBlankRowsDirtyChange?.(false);
    setBlankId((current) => current + 1);
    const missing = snapshots.filter((s) => !s.product_snapshot).length;
    setPasteStatus(
      `已添加 ${lines.length} 行。` +
        (missing ? `其中 ${missing} 个货号在产品库没找到，只填了货号。` : "") +
        (skus.length > wanted.length
          ? `一次最多 ${MAX_PASTED_SKUS} 个，其余 ${skus.length - wanted.length} 个没有加入。`
          : ""),
    );
  };
  const advanceRow = useEvent((index: number) => {
    const next = orderedItems[index + 1];
    requestFocus(next ? `item:${next.id}` : "blank");
  });
  const copy = useEvent(async (item: CommercialItem) => {
    const { id: _id, ...copyItem } = item;
    if (onItemsChange) {
      onItemsChange([
        ...items,
        {
          ...copyItem,
          id: newDraftCommercialItemId(),
          position: nextPosition(),
        },
      ]);
      return;
    }
    await provider.create(adapter.resource, {
      data: {
        ...copyItem,
        [adapter.parentKey]: documentId,
        position: nextPosition(),
      },
    });
    await onChanged();
  });
  const onDragEnd = async (result: {
    source: { index: number };
    destination: { index: number } | null;
  }) => {
    if (
      result.destination == null ||
      result.destination.index === result.source.index
    )
      return;
    if (onItemsChange) {
      const next = reorderVisibleCommercialItems(
        orderedItems,
        result.source.index,
        result.destination.index,
      );
      const byId = new Map(items.map((item) => [String(item.id), item]));
      onItemsChange(
        next.map(({ id, position }) => ({ ...byId.get(id)!, position })),
      );
      return;
    }
    try {
      await reorderCommercialItems(
        provider,
        kind,
        orderedItems,
        reorderVisibleCommercialItems(
          orderedItems,
          result.source.index,
          result.destination.index,
        ),
      );
      await onChanged();
    } catch {
      await onChanged();
    }
  };
  const layout = useMemo(
    () => lineLayout(kind, stacked, showCustomerCode, quoteFxActive),
    [kind, stacked, showCustomerCode, quoteFxActive],
  );
  const {
    columns,
    pinnedWidth,
    separateHandle,
    skuIndex,
    pinnedCell,
    summaryLabelSpan,
    minWidth,
    offsets,
  } = layout;
  const remove = useEvent((item: CommercialItem) => {
    if (onItemsChange)
      onItemsChange(items.filter((candidate) => candidate.id !== item.id));
    else
      void provider
        .delete(adapter.resource, { id: item.id, previousData: item })
        .then(onChanged);
  });
  const blankField = (
    <ProductLibraryLookup
      wideCommercial
      onSearchChange={(value) =>
        onBlankRowsDirtyChange?.(Boolean(value.trim()))
      }
      specificationMode={orderTemplate ? "none" : "all"}
      captureQuotePacking
      documentLanguage={documentLanguage}
      inputRef={(element) => {
        blankSkuRef.current = element;
      }}
      onSelected={(snapshot) => void createDraft(snapshot, "name")}
      manualEntry={manualEntry}
      onManualEntryChange={setManualEntry}
      onPasteSkus={(skus) => void addPastedSkus(skus)}
      onManualSku={(sku, advance) =>
        void createDraft({ sku }, advance ? "blank" : undefined)
      }
    />
  );
  const renderLine = (
    item: CommercialItem,
    itemIndex: number,
    visibleIndex: number,
  ) => {
    const lineId = String(item.id);
    return (
      <CommercialLine
        key={item.id}
        item={item}
        index={itemIndex}
        phone={phone}
        visibleIndex={visibleIndex}
        layout={layout}
        currency={currency}
        documentLanguage={documentLanguage}
        editable={editable}
        quoteFxRate={quoteFxRate}
        websiteSourceQuote={websiteSourceQuote}
        duplicateRow={duplicateOf.get(lineId)}
        inSession={!!onItemsChange}
        save={save}
        remove={
          phone
            ? (value) => {
                select(null);
                remove(value);
              }
            : remove
        }
        copy={
          phone
            ? (value) => {
                select(null);
                return copy(value);
              }
            : copy
        }
        advanceRow={advanceRow}
        isEntryKey={isEntryKey}
        setDrawer={
          phone
            ? (value) => {
                select(null);
                setDrawer(value);
              }
            : setDrawer
        }
        rowNameRefs={rowNameRefs}
        rowSkuRefs={rowSkuRefs}
        quoteSpecificationDraft={quoteSpecificationDrafts[lineId]}
        setQuoteSpecificationDrafts={setQuoteSpecificationDrafts}
        quoteCbmDraft={quoteCbmDrafts[lineId]}
        setQuoteCbmDrafts={setQuoteCbmDrafts}
        quoteCnyDraft={quoteCnyDrafts[lineId]}
        setQuoteCnyDrafts={setQuoteCnyDrafts}
        quoteUsdDraft={quoteUsdDrafts[lineId]}
        setQuoteUsdDrafts={setQuoteUsdDrafts}
        commercialPriceDraft={commercialPriceDrafts[lineId]}
        setCommercialPriceDrafts={setCommercialPriceDrafts}
      />
    );
  };
  const customerSetting = !compactQuote && (
    <label className="flex items-center gap-2">
      <input
        type="checkbox"
        checked={showCustomerCode}
        disabled={!editable}
        onChange={(event) =>
          orderTemplate
            ? onOrderCustomerCodeVisibleChange?.(event.target.checked)
            : setLocalShowCustomerCode(event.target.checked)
        }
      />
      显示客户货号
    </label>
  );
  return (
    <section
      className={
        editable
          ? "commercial-lines min-w-0 space-y-3"
          : // Read-only fields look like plain text, not boxes waiting for input.
            "commercial-lines commercial-lines-readonly min-w-0 space-y-3"
      }
    >
      {phone ? (
        <>
          <PhoneProducts
            active={active}
            select={select}
            save={phoneSave}
            settings={
              (phoneSettings || customerSetting) && (
                <>
                  {phoneSettings}
                  {customerSetting}
                </>
              )
            }
            summary={
              !compactQuote && (
                <>
                  <b>
                    {currency} {totals.subtotal.toFixed(2)}
                  </b>
                  <span>
                    产品小计 · {totals.cartons} 箱 · 共 {totals.quantity} 件
                  </span>
                </>
              )
            }
            lines={orderedItems.map((item): DocumentLine => {
              const product = item.product_snapshot ?? {};
              const packing = item.packing_snapshot ?? {};
              const price = compactQuote
                ? savedQuotePriceText(item)
                : savedPriceText(item);
              const amount = lineAmount(item.quantity, item.unit_price).toFixed(
                2,
              );
              const duplicate = duplicateOf.get(String(item.id));
              return {
                id: String(item.id),
                sku: item.sku,
                name: product.name,
                image: product.image_url,
                secondary:
                  compactQuote && formatQuoteCbm(packing)
                    ? "CBM " + formatQuoteCbm(packing)
                    : showCustomerCode && item.customer_code
                      ? "客户货号 · " + item.customer_code
                      : undefined,
                caption: compactQuote
                  ? packing.qty_per_carton
                    ? packing.qty_per_carton + " 件 / 箱"
                    : "装箱数 —"
                  : item.quantity + " × " + (price || "—"),
                value: !price
                  ? "待填单价"
                  : currency + " " + (compactQuote ? price : amount),
                warning:
                  duplicate !== undefined
                    ? "与第 " + duplicate + " 行货号相同"
                    : undefined,
                fields: [
                  ["客户货号", showCustomerCode ? item.customer_code : null],
                  [
                    "产品规格",
                    compactQuote
                      ? normalizeSpecificationDisplay(product.specification)
                      : product.specification,
                  ],
                  ["箱数", compactQuote ? null : packing.cartons],
                  ["每箱数量", packing.qty_per_carton],
                  [compactQuote ? "报价数量" : "总数量", item.quantity],
                  ["包装", packing.description],
                  ["要求", item.requirement],
                  [
                    "询价数量",
                    compactQuote && websiteSourceQuote
                      ? item.requested_quantity_snapshot
                      : null,
                  ],
                  [
                    "人民币单价",
                    quoteFxActive ? item.source_cny_unit_price : null,
                  ],
                  ["单价", price],
                  ["CBM", compactQuote ? formatQuoteCbm(packing) : null],
                  ["备注", item.notes],
                ],
              };
            })}
            editor={
              editable ? (i) => renderLine(orderedItems[i], i, i) : undefined
            }
            move={(from, to) =>
              void onDragEnd({
                source: { index: from },
                destination: { index: to },
              })
            }
          />
          {editable && (
            <div key={blankId} className="dp-add">
              <strong>添加产品</strong>
              {blankField}
              <small>支持粘贴多行货号</small>
            </div>
          )}
        </>
      ) : (
        <>
          {customerSetting}
          <div
            className="romiku-items-scroll"
            data-stacked={stacked || undefined}
            style={{ "--frozen-width": `${pinnedWidth}px` } as CSSProperties}
          >
            <DragDropContext onDragEnd={onDragEnd}>
              <Droppable droppableId="commercial-lines">
                {(provided) => (
                  <table
                    ref={tableRef}
                    className="romiku-items-table w-full table-fixed text-sm"
                    style={{ minWidth }}
                  >
                    <colgroup>
                      {columns.map(([header, width]) => (
                        <col
                          key={header}
                          style={{ width: `${(100 * width) / minWidth}%` }}
                        />
                      ))}
                    </colgroup>
                    <thead>
                      <tr>
                        {columns.map(([header], index) => (
                          <th
                            scope="col"
                            {...pinnedCell(index)}
                            className={
                              index >= summaryLabelSpan &&
                              (compactQuote || index < columns.length - 1)
                                ? "p-2 text-right"
                                : "p-2 text-left"
                            }
                            key={header}
                          >
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody ref={provided.innerRef} {...provided.droppableProps}>
                      {visibleRows.map((row, visibleIndex) => {
                        if (row.kind === "empty") {
                          return (
                            <tr
                              className="scroll-mb-3 border-t bg-muted/20"
                              key={`draft-${row.row.id}`}
                            >
                              {separateHandle && (
                                <td
                                  {...pinnedCell(0)}
                                  className="p-2 text-muted-foreground"
                                >
                                  —
                                </td>
                              )}
                              <td
                                {...pinnedCell(skuIndex - 1)}
                                className="text-muted-foreground"
                              >
                                {visibleIndex + 1}
                              </td>
                              <td {...pinnedCell(skuIndex)} className="p-1">
                                {blankField}
                              </td>
                              {columns
                                .slice(skuIndex + 1)
                                .map(([header], i) => (
                                  <td
                                    key={header}
                                    {...pinnedCell(i + skuIndex + 1)}
                                  />
                                ))}
                            </tr>
                          );
                        }
                        return renderLine(
                          row.item,
                          row.itemIndex,
                          visibleIndex,
                        );
                      })}
                      {provided.placeholder}
                    </tbody>
                    {!compactQuote && (
                      <tfoot>
                        <tr className="border-t font-semibold">
                          <td
                            data-frozen="edge"
                            style={{ left: 0 }}
                            colSpan={offsets.length}
                          >
                            汇总
                          </td>
                          <td colSpan={summaryLabelSpan - offsets.length} />
                          {!orderTemplate && <td />}
                          <td className="text-right">{totals.cartons}</td>
                          {orderTemplate && <td />}
                          <td className="text-right">{totals.quantity}</td>
                          <td></td>
                          <td className="text-right">
                            {currency} {totals.subtotal.toFixed(2)}
                          </td>
                          <td />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                )}
              </Droppable>
            </DragDropContext>
          </div>
          {editable && (
            <Button type="button" onClick={() => requestFocus("blank")}>
              新增产品行
            </Button>
          )}
          {editable && (
            <p className="text-muted-foreground text-xs">
              可以从 Excel 复制一列货号，粘贴到最后一行的货号框里，一次加多行。
            </p>
          )}
        </>
      )}
      {failedBatch && editable && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"
        >
          <span>
            产品或装箱资料查询失败，本批尚未添加（
            {failedBatch.slice(0, 3).join("、")}
            {failedBatch.length > 3 ? "…" : ""}）。
          </span>
          <Button type="button" size="sm" onClick={() => void processQueue()}>
            重试本批
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void processQueue(true)}
          >
            取消本批
          </Button>
        </div>
      )}
      {pasteStatus && editable && (
        <p role="status" className="text-sm">
          {pasteStatus}
        </p>
      )}
      <CommercialItemDrawer
        quote={compactQuote}
        item={drawer}
        onClose={() => setDrawer(null)}
        onSave={(next) => {
          setDrawer(next);
          void save(next, {
            product_snapshot: next.product_snapshot,
            packing_snapshot: next.packing_snapshot,
            requirement: next.requirement,
            notes: next.notes,
          });
        }}
      />
    </section>
  );
}

const formatQuoteCbm = (packing: Record<string, unknown>) => {
  const value = cartonCbmFromPacking(packing);
  return value == null ? "" : value.toFixed(3);
};
const parseQuoteCbm = (value: string) => {
  const raw = value.trim();
  if (!raw) return null;
  if (!/^\d+(?:\.\d{1,3})?$/.test(raw)) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
};
const formatQuotePrice = (value: unknown) => {
  if (value === null || value === undefined || value === "") return "";
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed.toFixed(4) : "";
};
const savedPriceText = (item: CommercialItem) =>
  item.unit_price_entered === false ? "" : String(item.unit_price);
const savedQuotePriceText = (item: CommercialItem) =>
  item.unit_price_entered === false ? "" : formatQuotePrice(item.unit_price);

function lineLayout(
  kind: CommercialDocumentKind,
  stacked: boolean,
  showCustomerCode: boolean,
  quoteFxActive: boolean,
) {
  const compactQuote = kind === "quote";
  const orderTemplate = kind === "order";
  const separateHandle = !compactQuote && !stacked;
  const pinCustomerCode = orderTemplate && showCustomerCode && !stacked;
  const columns: Array<[header: string, width: number]> = [];
  if (separateHandle) columns.push(["", 30]);
  columns.push([
    kind === "pi" ? "序号" : "No.",
    stacked ? 32 : compactQuote ? 52 : 44,
  ]);
  const skuIndex = columns.length;
  if (stacked) {
    columns.push(["货号 / 产品名称", 136]);
  } else {
    columns.push([kind === "pi" ? "货号/SKU" : "货号", 156]);
    if (pinCustomerCode) columns.push(["客户货号", 108]);
    columns.push(["产品名称", 152]);
  }
  // All pinned cells, including the entry row, use the same offsets as the
  // colgroup. The table only scrolls when it is at its minimum width.
  let pinnedWidth = 0;
  const offsets = columns.map(([, width]) => {
    const left = pinnedWidth;
    pinnedWidth += width;
    return left;
  });
  const pinnedCell = (index: number) =>
    index < offsets.length
      ? {
          "data-frozen": index === offsets.length - 1 ? "edge" : "",
          style: { left: offsets[index] },
        }
      : {};
  if (stacked && orderTemplate && showCustomerCode)
    columns.push(["客户货号", 108]);
  columns.push(["图片", 64]);
  if (kind === "pi" && showCustomerCode) columns.push(["客户货号", 108]);
  columns.push([kind === "pi" ? "描述与规格" : "产品规格", 188]);
  const summaryLabelSpan = columns.length;
  if (orderTemplate) columns.push(["箱数", 68]);
  columns.push([kind === "pi" ? "Qty/Ctn" : "装箱数", 76]);
  if (kind === "pi") columns.push(["箱数", 68]);
  if (!compactQuote) columns.push(["总数量", 80]);
  if (quoteFxActive) columns.push(["人民币单价", 98]);
  columns.push([quoteFxActive ? "单价(USD)" : "单价", 96]);
  if (compactQuote) columns.push(["CBM", 86]);
  else
    columns.push(
      [orderTemplate ? "总金额" : "金额", 106],
      [orderTemplate ? "⋯" : "操作", 52],
    );
  const minWidth = columns.reduce((sum, [, width]) => sum + width, 0);

  return {
    columns,
    pinnedWidth,
    separateHandle,
    pinCustomerCode,
    skuIndex,
    pinnedCell,
    summaryLabelSpan,
    minWidth,
    offsets,
    compactQuote,
    orderTemplate,
    quoteFxActive,
    stacked,
    showCustomerCode,
  };
}
type DraftSetter = React.Dispatch<React.SetStateAction<Record<string, string>>>;
type InputRefs = React.RefObject<Record<string, HTMLInputElement | null>>;

// Pass only this line's raw drafts. Stable event handlers read the latest
// document for copy, delete, navigation and writes to other rows.
const CommercialLine = memo(function CommercialLine({
  phone,
  item,
  index,
  visibleIndex,
  layout,
  currency,
  documentLanguage,
  editable,
  quoteFxRate,
  websiteSourceQuote,
  duplicateRow,
  inSession,
  save,
  remove,
  copy,
  advanceRow,
  isEntryKey,
  setDrawer,
  rowNameRefs,
  rowSkuRefs,
  quoteSpecificationDraft,
  setQuoteSpecificationDrafts,
  quoteCbmDraft,
  setQuoteCbmDrafts,
  quoteCnyDraft,
  setQuoteCnyDrafts,
  quoteUsdDraft,
  setQuoteUsdDrafts,
  commercialPriceDraft,
  setCommercialPriceDrafts,
}: {
  item: CommercialItem;
  index: number;
  visibleIndex: number;
  phone: boolean;
  layout: ReturnType<typeof lineLayout>;
  currency: string;
  documentLanguage: DocumentLanguage;
  editable: boolean;
  quoteFxRate: unknown;
  websiteSourceQuote: boolean;
  duplicateRow: number | undefined;
  inSession: boolean;
  save: (item: CommercialItem, patch: Record<string, unknown>) => Promise<void>;
  remove: (item: CommercialItem) => void;
  copy: (item: CommercialItem) => Promise<void>;
  advanceRow: (index: number) => void;
  isEntryKey: (event: KeyboardEvent<HTMLElement>) => boolean;
  setDrawer: (item: CommercialItem) => void;
  rowNameRefs: InputRefs;
  rowSkuRefs: InputRefs;
  quoteSpecificationDraft: string | undefined;
  setQuoteSpecificationDrafts: DraftSetter;
  quoteCbmDraft: string | undefined;
  setQuoteCbmDrafts: DraftSetter;
  quoteCnyDraft: string | undefined;
  setQuoteCnyDrafts: DraftSetter;
  quoteUsdDraft: string | undefined;
  setQuoteUsdDrafts: DraftSetter;
  commercialPriceDraft: string | undefined;
  setCommercialPriceDrafts: DraftSetter;
}) {
  const {
    compactQuote,
    orderTemplate,
    quoteFxActive,
    stacked,
    showCustomerCode,
    separateHandle,
    pinCustomerCode,
    pinnedCell,
    skuIndex,
    offsets,
  } = layout;
  const lineId = String(item.id);
  const customerCodeCell = (
    <td {...(pinCustomerCode ? pinnedCell(skuIndex + 1) : {})}>
      <input
        aria-label={`客户货号 ${item.sku}`}
        className="min-w-0 w-full rounded border p-1"
        value={String(item.customer_code ?? "")}
        disabled={!editable}
        onChange={(event) => {
          if (inSession) void save(item, { customer_code: event.target.value });
        }}
        onBlur={(event) => {
          if (!inSession)
            void save(item, { customer_code: event.target.value });
        }}
      />
    </td>
  );
  const product = (item.product_snapshot ?? {}) as Record<string, unknown>;
  const packing = (item.packing_snapshot ?? {}) as Record<string, unknown>;
  const updatePacking = async (key: string, value: unknown) => {
    const nextPacking = { ...packing, [key]: value };
    const quantity =
      !compactQuote &&
      (key === "cartons" || key === "qty_per_carton") &&
      !packing.quantity_manual
        ? quantityFromPacking(nextPacking)
        : item.quantity;
    await save(item, {
      packing_snapshot: nextPacking,
      quantity,
    });
  };

  const commitQuoteCbm = async () => {
    const current = quoteCbmDraft ?? formatQuoteCbm(packing);
    const parsed = parseQuoteCbm(current);
    if (parsed === undefined) {
      setQuoteCbmDrafts((drafts) => ({
        ...drafts,
        [lineId]: formatQuoteCbm(packing),
      }));
      return;
    }
    const formatted = parsed === null ? "" : parsed.toFixed(3);
    setQuoteCbmDrafts((drafts) => ({
      ...drafts,
      [lineId]: formatted,
    }));
    await updatePacking("carton_cbm", parsed);
  };
  const updateQuoteCnyPrice = async (raw: string) => {
    const sourceCny = raw === "" ? null : parseQuoteSourceCnyUnitPrice(raw);
    let unitPrice = item.unit_price;
    if (raw === "") {
      unitPrice = 0;
    } else if (quoteFxActive) {
      try {
        unitPrice = calculateQuoteUsdUnitPrice(raw, quoteFxRate);
      } catch {
        // Keep the saved CNY source price until a valid rate arrives.
      }
    }
    await save(item, {
      source_cny_unit_price: sourceCny,
      unit_price: unitPrice,
      unit_price_entered: raw !== "",
    });
  };
  const commitQuoteCnyPrice = async () => {
    const raw = quoteCnyDraft ?? formatQuotePrice(item.source_cny_unit_price);
    try {
      await updateQuoteCnyPrice(raw);
      setQuoteCnyDrafts((drafts) => ({
        ...drafts,
        [lineId]: formatQuotePrice(raw),
      }));
    } catch {
      setQuoteCnyDrafts((drafts) => ({
        ...drafts,
        [lineId]: formatQuotePrice(item.source_cny_unit_price),
      }));
    }
  };
  const updateQuoteUsdPrice = async (raw: string) => {
    await save(item, {
      unit_price: raw === "" ? 0 : parseQuoteUsdUnitPrice(raw),
      unit_price_entered: raw !== "",
    });
  };
  const commitQuoteUsdPrice = async () => {
    const raw = quoteUsdDraft ?? savedQuotePriceText(item);
    try {
      await updateQuoteUsdPrice(raw);
      setQuoteUsdDrafts((drafts) => ({
        ...drafts,
        [lineId]: raw === "" ? "" : formatQuotePrice(raw),
      }));
    } catch {
      setQuoteUsdDrafts((drafts) => ({
        ...drafts,
        [lineId]: savedQuotePriceText(item),
      }));
    }
  };
  const nameField = (
    <>
      <RequestedQuantity
        websiteSource={compactQuote && websiteSourceQuote}
        value={item.requested_quantity_snapshot}
      />
      <div className="flex items-start gap-1">
        <div
          className="line-product-name min-w-0 flex-1"
          data-name={String(product.name ?? "")}
        >
          <input
            ref={(element) => {
              rowNameRefs.current[lineId] = element;
            }}
            aria-label={`产品名称 ${item.sku}`}
            title={String(product.name ?? "")}
            placeholder={
              product.language && !product.name
                ? "待翻译：请填写所选语言名称"
                : undefined
            }
            className="min-w-0 w-full rounded border p-1"
            value={String(product.name ?? "")}
            disabled={!editable}
            onChange={(event) => {
              if (!inSession) return;
              void save(item, {
                product_snapshot: {
                  ...product,
                  name: event.target.value,
                },
              });
            }}
            onBlur={(event) => {
              if (inSession) return;
              void save(item, {
                product_snapshot: {
                  ...product,
                  name: event.target.value,
                },
              });
            }}
          />
        </div>
        {compactQuote && editable && (
          <details className="relative">
            <summary aria-label="行操作" className="cursor-pointer">
              ⋯
            </summary>
            <div className="absolute right-0 z-10 w-max space-y-1 rounded border bg-background p-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => void copy(item)}
              >
                复制行
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDrawer(item)}
              >
                更多详情
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => remove(item)}
              >
                删除行
              </Button>
            </div>
          </details>
        )}
      </div>
    </>
  );
  const renderRow = (drag?: DraggableProvided) => (
    <tr
      className="group/line border-t"
      ref={drag?.innerRef}
      onKeyDown={(event) => {
        const field = event.target;
        if (
          event.defaultPrevented ||
          event.key !== "Enter" ||
          !(field instanceof HTMLInputElement) ||
          field.disabled ||
          field.readOnly ||
          !["text", "number", "search"].includes(field.type)
        )
          return;
        if (!isEntryKey(event)) return;
        event.preventDefault();
        advanceRow(index);
      }}
      {...({
        ...drag?.draggableProps,
        style: drag?.draggableProps.style as CSSProperties,
      } as HTMLAttributes<HTMLTableRowElement>)}
    >
      {separateHandle && (
        <td {...pinnedCell(0)} className="p-2" {...drag?.dragHandleProps}>
          ⠿
        </td>
      )}
      <td
        {...pinnedCell(skuIndex - 1)}
        {...(!separateHandle ? drag?.dragHandleProps : {})}
      >
        {!separateHandle && <span>⠿ </span>}
        {visibleIndex + 1}
      </td>
      <td {...pinnedCell(skuIndex)} className="p-1">
        {editable ? (
          <ProductLibraryLookup
            wideCommercial={!phone}
            sku={item.sku}
            onAdvance={() => advanceRow(index)}
            inputRef={(element) => {
              rowSkuRefs.current[lineId] = element;
            }}
            specificationMode={orderTemplate ? "none" : "all"}
            captureQuotePacking
            documentLanguage={documentLanguage}
            onSelected={(snapshot) => {
              void save(item, { ...snapshot });
              setTimeout(
                () => rowNameRefs.current[String(item.id)]?.focus(),
                0,
              );
            }}
            onManualSku={(sku) =>
              void save(item, clearProductIdentityForManualSku(item, sku))
            }
          />
        ) : (
          <span>{item.sku}</span>
        )}
        {duplicateRow !== undefined && (
          <p role="note" className="text-xs text-amber-700">
            与第 {duplicateRow} 行货号相同
          </p>
        )}
        {stacked && nameField}
      </td>
      {showCustomerCode && orderTemplate && customerCodeCell}
      {!stacked && <td {...pinnedCell(offsets.length - 1)}>{nameField}</td>}
      <td>
        <ProductSnapshotImage
          itemId={item.id}
          sku={item.sku}
          imageUrl={product.image_url}
        />
      </td>
      {orderTemplate && (
        <td>
          <textarea
            aria-label="描述与规格"
            placeholder={
              Array.isArray(product.translation_pending) &&
              product.translation_pending.includes("specification")
                ? "待翻译：请补齐所选语言规格"
                : undefined
            }
            className="min-h-8 w-full resize-y rounded border p-1"
            value={String(product.specification ?? "")}
            disabled={!editable}
            onChange={(event) =>
              inSession &&
              void save(item, {
                product_snapshot: {
                  ...product,
                  specification: event.target.value,
                },
              })
            }
            onBlur={(event) =>
              !inSession &&
              void save(item, {
                product_snapshot: {
                  ...product,
                  specification: event.target.value,
                },
              })
            }
          />
        </td>
      )}
      {showCustomerCode && !orderTemplate && !compactQuote && customerCodeCell}
      {!orderTemplate && (
        <td>
          <textarea
            aria-label="描述与规格"
            placeholder={
              Array.isArray(product.translation_pending) &&
              product.translation_pending.includes("specification")
                ? "待翻译：请补齐所选语言规格"
                : undefined
            }
            className="min-h-8 w-full resize-y rounded border p-1"
            value={
              compactQuote
                ? (quoteSpecificationDraft ??
                  normalizeSpecificationDisplay(product.specification))
                : String(product.specification ?? "")
            }
            disabled={!editable}
            onChange={(event) => {
              if (compactQuote)
                setQuoteSpecificationDrafts((drafts) => ({
                  ...drafts,
                  [lineId]: event.target.value,
                }));
              if (inSession)
                void save(item, {
                  product_snapshot: {
                    ...product,
                    specification: event.target.value,
                  },
                });
            }}
            onBlur={(event) => {
              if (compactQuote)
                setQuoteSpecificationDrafts((drafts) => {
                  const next = { ...drafts };
                  delete next[lineId];
                  return next;
                });
              if (!inSession)
                void save(item, {
                  product_snapshot: {
                    ...product,
                    specification: event.target.value,
                  },
                });
            }}
          />
        </td>
      )}
      {orderTemplate && (
        <td>
          <input
            className="w-full rounded border p-1"
            type="number"
            inputMode={phone ? "decimal" : undefined}
            aria-label={phone ? "箱数" : undefined}
            value={String(packing.cartons ?? "")}
            disabled={!editable}
            onChange={(event) =>
              inSession && void updatePacking("cartons", event.target.value)
            }
            onBlur={(event) =>
              !inSession && void updatePacking("cartons", event.target.value)
            }
          />
        </td>
      )}
      <td>
        <input
          aria-label={phone ? "每箱数量" : compactQuote ? "Qty/Ctn" : undefined}
          className="w-full rounded border p-1"
          type="number"
          inputMode={phone ? "decimal" : undefined}
          min="0"
          step="any"
          value={String(packing.qty_per_carton ?? "")}
          disabled={!editable}
          onChange={(event) => {
            if (inSession)
              void updatePacking("qty_per_carton", event.target.value);
          }}
          onBlur={(event) => {
            if (!inSession)
              void updatePacking("qty_per_carton", event.target.value);
          }}
        />
      </td>
      {!compactQuote && !orderTemplate && (
        <td>
          <input
            className="w-full rounded border p-1"
            type="number"
            inputMode={phone ? "decimal" : undefined}
            aria-label={phone ? "箱数" : undefined}
            value={String(packing.cartons ?? "")}
            disabled={!editable}
            onChange={(event) => {
              if (inSession) void updatePacking("cartons", event.target.value);
            }}
            onBlur={(event) => {
              if (!inSession) void updatePacking("cartons", event.target.value);
            }}
          />
        </td>
      )}
      {!compactQuote && (
        <td>
          <input
            className="w-full rounded border p-1"
            type="number"
            inputMode={phone ? "decimal" : undefined}
            aria-label={phone ? "总数量" : undefined}
            value={String(item.quantity)}
            disabled={!editable}
            onChange={(event) => {
              if (inSession)
                void save(item, {
                  quantity: Number(event.target.value),
                  packing_snapshot: {
                    ...packing,
                    quantity_manual: true,
                  },
                });
            }}
            onBlur={(event) => {
              if (!inSession)
                void save(item, {
                  quantity: Number(event.target.value),
                  packing_snapshot: {
                    ...packing,
                    quantity_manual: true,
                  },
                });
            }}
          />
        </td>
      )}
      {quoteFxActive ? (
        <>
          <td>
            <input
              aria-label="人民币单价"
              className="w-full rounded border p-1"
              type="number"
              min="0"
              step="0.0001"
              inputMode="decimal"
              value={
                quoteCnyDraft ?? formatQuotePrice(item.source_cny_unit_price)
              }
              disabled={!editable}
              onChange={(event) => {
                const raw = event.target.value;
                setQuoteCnyDrafts((drafts) => ({
                  ...drafts,
                  [lineId]: raw,
                }));
                try {
                  parseQuoteSourceCnyUnitPrice(raw);
                  void updateQuoteCnyPrice(raw);
                } catch {
                  // Preserve a valid partial decimal draft.
                }
              }}
              onBlur={() => void commitQuoteCnyPrice()}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || !isEntryKey(event)) return;
                event.preventDefault();
                advanceRow(index);
              }}
            />
          </td>
          <td>
            <input
              aria-label="单价(USD)"
              className="w-full rounded border p-1"
              readOnly
              value={savedQuotePriceText(item)}
            />
          </td>
        </>
      ) : (
        <td>
          <input
            aria-label="单价"
            className="w-full rounded border p-1"
            type="number"
            min={compactQuote ? "0" : undefined}
            step={compactQuote ? "0.0001" : "0.01"}
            inputMode={phone || compactQuote ? "decimal" : undefined}
            value={
              compactQuote
                ? (quoteUsdDraft ?? savedQuotePriceText(item))
                : (commercialPriceDraft ?? savedPriceText(item))
            }
            disabled={!editable}
            onChange={(event) => {
              if (compactQuote) {
                const raw = event.target.value;
                setQuoteUsdDrafts((drafts) => ({
                  ...drafts,
                  [lineId]: raw,
                }));
                try {
                  parseQuoteUsdUnitPrice(raw);
                  void updateQuoteUsdPrice(raw);
                } catch {
                  // Preserve a valid partial decimal draft.
                }
              } else {
                const raw = event.target.value;
                setCommercialPriceDrafts((drafts) => ({
                  ...drafts,
                  [lineId]: raw,
                }));
                if (inSession) {
                  try {
                    void save(item, {
                      unit_price: raw === "" ? 0 : parseQuoteUsdUnitPrice(raw),
                      unit_price_entered: raw !== "",
                    });
                  } catch {
                    // Preserve an incomplete decimal draft until blur.
                  }
                }
              }
            }}
            onBlur={(event) => {
              if (compactQuote) void commitQuoteUsdPrice();
              else if (!inSession) {
                const raw = event.target.value;
                try {
                  void save(item, {
                    unit_price: raw === "" ? 0 : parseQuoteUsdUnitPrice(raw),
                    unit_price_entered: raw !== "",
                  });
                } catch {
                  setCommercialPriceDrafts((drafts) => ({
                    ...drafts,
                    [lineId]: savedPriceText(item),
                  }));
                }
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                if (!isEntryKey(event)) return;
                event.preventDefault();
                advanceRow(index);
              } else if (event.key === "Tab" && !event.shiftKey) {
                event.preventDefault();
                advanceRow(index);
              }
            }}
          />
        </td>
      )}
      {compactQuote && (
        <td>
          <input
            aria-label="CBM"
            className="w-full rounded border p-1"
            type="number"
            min="0"
            step="0.001"
            inputMode="decimal"
            value={quoteCbmDraft ?? formatQuoteCbm(packing)}
            disabled={!editable}
            onChange={(event) => {
              const raw = event.target.value;
              setQuoteCbmDrafts((drafts) => ({
                ...drafts,
                [lineId]: raw,
              }));
              const parsed = parseQuoteCbm(raw);
              if (inSession && parsed !== undefined)
                void updatePacking("carton_cbm", parsed);
            }}
            onBlur={() => void commitQuoteCbm()}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || !isEntryKey(event)) return;
              event.preventDefault();
              advanceRow(index);
            }}
          />
        </td>
      )}
      {!compactQuote && (
        <td className="text-right">
          {currency} {lineAmount(item.quantity, item.unit_price).toFixed(2)}
        </td>
      )}
      {!compactQuote && (
        <td>
          {editable && (
            <details className="relative">
              <summary aria-label="行操作" className="cursor-pointer">
                ⋯
              </summary>
              <div className="absolute right-0 z-10 w-max space-y-1 rounded border bg-background p-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void copy(item)}
                >
                  复制行
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDrawer(item)}
                >
                  更多详情
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => remove(item)}
                >
                  删除行
                </Button>
              </div>
            </details>
          )}
        </td>
      )}
    </tr>
  );
  if (phone)
    return (
      <PhoneFields
        row={renderRow()}
        labels={layout.columns.map(([label]) => label)}
        skip={["序号", "No.", "图片"]}
      />
    );
  return (
    <Draggable
      draggableId={String(item.id)}
      index={index}
      isDragDisabled={!editable}
    >
      {renderRow}
    </Draggable>
  );
});
