import { useEffect, useLayoutEffect, useRef, useState, type Ref } from "react";
import { createPortal } from "react-dom";
import { cartonCbmFromPacking } from "./commercialLineItems";
import {
  loadProductProcurementOverlay,
  type ProductOverlay,
} from "../products/productProcurementOverlay";
import { ProductCandidateImage } from "../products/ProductCandidateImage";
import type { SanityCatalogProduct } from "../products/sanityCatalogSource";
import { createSanityCatalogSource } from "../products/sanityCatalogSource";
import { createSupabaseProcurementOverlayClient } from "../products/supabaseProcurementOverlayClient";
import {
  catalogThumbnailImageCandidates,
  loadWebsiteProductDetails,
} from "../products/websiteProductImages";

export type ProductSpecificationMode = "all" | "machines-only" | "none";
import {
  productText,
  productLanguages,
  localizedProductText,
  type DocumentLanguage,
} from "./productLanguage";
export type { DocumentLanguage } from "./productLanguage";

const SEARCH_PANEL_MIN_WIDTH = 480;

export function commercialSearchPanelPosition(
  viewportWidth: number,
  viewportHeight: number,
  anchor: Pick<DOMRect, "left" | "top" | "bottom" | "width">,
) {
  const margin = 12;
  // At least wide enough to read the name and specification of each result.
  const width = Math.max(
    0,
    Math.min(
      Math.max(anchor.width, SEARCH_PANEL_MIN_WIDTH),
      viewportWidth - margin * 2,
    ),
  );
  const left = Math.max(
    margin,
    Math.min(anchor.left, viewportWidth - width - margin),
  );
  const below = viewportHeight - anchor.bottom - margin - 4;
  const above = anchor.top - margin - 4;
  const openAbove = below < 320 && above > below;
  const maxHeight = Math.max(0, Math.min(320, openAbove ? above : below));
  const top = openAbove ? anchor.top - 4 : anchor.bottom + 4;
  return {
    left,
    top,
    width,
    maxHeight,
    transform: openAbove ? "translateY(-100%)" : undefined,
  };
}

export function shouldImportProductSpecifications(
  kind: "quote" | "pi" | "order",
  product: SanityCatalogProduct,
) {
  if (kind !== "quote") return false;
  const categoryParts: string[] = [];
  let category = product.category;
  while (category) {
    categoryParts.push(
      category._id ?? "",
      category.slug?.current ?? "",
      category.title?.zh ?? "",
      category.title?.en ?? "",
      category.title?.es ?? "",
    );
    category = category.parent;
  }
  const categoryText = categoryParts.join(" ").toLowerCase();
  return /machine|设备|机器/.test(categoryText);
}

export function createItemSnapshot(
  product: SanityCatalogProduct,
  resolvedImageUrl?: string,
  options: {
    includeSpecification?: boolean;
    documentLanguage?: DocumentLanguage;
    localizedPowerSupply?: Record<string, string>;
    procurementPacking?: Pick<
      ProductOverlay,
      | "supplierCount"
      | "qtyPerCarton"
      | "lengthCm"
      | "widthCm"
      | "heightCm"
      | "cartonWeightKg"
    >;
    includeUnit?: boolean;
    includeCartonWeight?: boolean;
  } = {},
) {
  const language = options.documentLanguage ?? "zh";
  const text = productText(product, language, options.localizedPowerSupply);
  const localized = Object.fromEntries(
    Object.keys(productLanguages).map((key) => [
      key,
      productText(
        product,
        key as DocumentLanguage,
        options.localizedPowerSupply,
      ),
    ]),
  );
  const specification = text.specification;
  const overlay = options.procurementPacking;
  // The overlay resolves supplier overrides over product defaults per field.
  // A product with no supplier can still carry its own packing defaults.
  const hasPackingOverlay = Boolean(
    overlay &&
      (overlay.supplierCount === 1 ||
        overlay.qtyPerCarton != null ||
        overlay.lengthCm != null ||
        overlay.widthCm != null ||
        overlay.heightCm != null ||
        overlay.cartonWeightKg != null),
  );
  const packing = {
    description:
      product.packaging?.zh ??
      product.packaging?.en ??
      product.packaging?.es ??
      "",
    qty_per_carton: hasPackingOverlay
      ? (overlay?.qtyPerCarton ??
        (product.cartonQty == null ? null : Number(product.cartonQty)))
      : product.cartonQty == null
        ? null
        : Number(product.cartonQty),
    ...(hasPackingOverlay
      ? {
          length_cm: overlay?.lengthCm ?? null,
          width_cm: overlay?.widthCm ?? null,
          height_cm: overlay?.heightCm ?? null,
          ...(options.includeCartonWeight
            ? { carton_weight_kg: overlay?.cartonWeightKg ?? null }
            : {}),
        }
      : {}),
  };
  const cartonCbm = cartonCbmFromPacking(packing);
  return {
    sanity_product_id: product.id,
    sku: product.sku ?? "",
    product_snapshot: {
      name: text.name,
      language,
      localized_text: localized,
      automatic_text: text,
      translation_pending: [
        !text.name && "name",
        // Without an imported specification there is nothing to translate.
        options.includeSpecification !== false &&
          !specification &&
          "specification",
      ].filter(Boolean),
      image_url: resolvedImageUrl ?? null,
      moq: product.moqQuantity ?? null,
      ...(options.includeUnit
        ? { unit: localizedProductText(product.moqUnit, language) }
        : {}),
      ...(options.includeSpecification === false ? {} : { specification }),
    },
    packing_snapshot: {
      ...packing,
      ...(cartonCbm == null ? {} : { carton_cbm: cartonCbm }),
    },
  };
}

// Optional website enrichment must not leave a visible product unselectable.
function boundedWebsiteDetails(
  products: SanityCatalogProduct[],
  signal: AbortSignal,
) {
  return new Promise<
    Awaited<ReturnType<typeof loadWebsiteProductDetails>> | undefined
  >((resolve) => {
    const controller = new AbortController();
    let settled = false;
    const finish = (
      value?: Awaited<ReturnType<typeof loadWebsiteProductDetails>>,
    ) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      resolve(value);
    };
    const cancel = () => {
      controller.abort();
      finish();
    };
    const timer = setTimeout(cancel, 3000);
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) {
      cancel();
      return;
    }
    loadWebsiteProductDetails(products, controller.signal).then(finish, () =>
      finish(),
    );
  });
}

/**
 * The one product whose SKU is exactly the typed text (ignoring letter case),
 * or undefined when there is none or more than one.
 */
/** One SKU per non-empty line; from a spreadsheet, the first cell of each row. */
export function pastedSkus(text: string) {
  return text
    .split(/\r?\n/)
    .map((line) => line.split("\t")[0].trim())
    .filter(Boolean);
}

/**
 * Item snapshots for a pasted list of SKUs, read only from the library. A SKU
 * with no exact, unique library match keeps only the SKU.
 */
export async function snapshotsForSkus(
  skus: string[],
  options: {
    includeSpecification?: boolean;
    documentLanguage?: DocumentLanguage;
    capturePacking?: boolean;
  } = {},
): Promise<Array<Record<string, unknown> & { sku: string }>> {
  const source = createSanityCatalogSource();
  const found = await Promise.all(
    skus.map(async (sku) => {
      const page = await source
        .getPage({ search: sku, includeUnpublished: true })
        .catch(() => undefined);
      return page ? exactSkuMatch(page.products, sku) : undefined;
    }),
  );
  const products = found.filter((product): product is SanityCatalogProduct =>
    Boolean(product),
  );
  const overlay =
    options.capturePacking && products.length
      ? await loadProductProcurementOverlay(
          products,
          createSupabaseProcurementOverlayClient(),
        ).catch(() => undefined)
      : undefined;
  return skus.map((sku, index) => {
    const product = found[index];
    if (!product) return { sku };
    return createItemSnapshot(
      product,
      catalogThumbnailImageCandidates(product)[0],
      {
        documentLanguage: options.documentLanguage,
        includeSpecification: options.includeSpecification,
        procurementPacking: overlay?.get(product.id),
      },
    );
  });
}

export function exactSkuMatch(products: SanityCatalogProduct[], text: string) {
  const wanted = text.trim().toUpperCase();
  if (!wanted) return undefined;
  const matches = products.filter(
    (product) => (product.sku ?? "").trim().toUpperCase() === wanted,
  );
  return matches.length === 1 ? matches[0] : undefined;
}

export function ProductLibraryLookup({
  sku = "",
  onSelected,
  onManualSku,
  manualEntry = false,
  onManualEntryChange,
  onAdvance,
  onSearchChange,
  inputRef,
  specificationMode = "all",
  documentLanguage = "zh",
  captureQuotePacking = false,
  capturePacking = false,
  includeUnit = false,
  wideCommercial = false,
  onPasteSkus,
}: {
  sku?: string;
  onSelected: (snapshot: ReturnType<typeof createItemSnapshot>) => void;
  onManualSku: (sku: string, advance?: boolean) => void;
  manualEntry?: boolean;
  onManualEntryChange?: (manual: boolean) => void;
  onAdvance?: () => void;
  onSearchChange?: (value: string) => void;
  inputRef?: Ref<HTMLInputElement>;
  specificationMode?: ProductSpecificationMode;
  documentLanguage?: DocumentLanguage;
  /** Capture effective CRM packing only when selecting into a Quote. */
  captureQuotePacking?: boolean;
  /** Capture effective CRM packing only when a new document snapshot is selected. */
  capturePacking?: boolean;
  /** Save the Product Library unit in the selected item snapshot. */
  includeUnit?: boolean;
  /** Portal only the results outside the commercial table's scroll container. */
  wideCommercial?: boolean;
  /** Receives a pasted column of two or more SKUs instead of one search. */
  onPasteSkus?: (skus: string[]) => void;
}) {
  const [search, setSearch] = useState(sku);
  const [query, setQuery] = useState<{ text: string; version: number } | null>(
    null,
  );
  const generation = useRef(0);
  const debounce = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const composing = useRef(false);
  const selecting = useRef(false);
  /** Text whose exact SKU should be picked as soon as its search finishes. */
  const pickWhenReady = useRef<string | null>(null);
  const detailsPending = useRef<
    ReturnType<typeof boundedWebsiteDetails> | undefined
  >(undefined);
  const [searchError, setSearchError] = useState(false);
  const [products, setProducts] = useState<SanityCatalogProduct[]>([]);
  const [images, setImages] = useState<Map<string, string>>(new Map());
  const loadedImages = useRef<Map<string, string>>(new Map());
  const [localizedPowerSupplies, setLocalizedPowerSupplies] = useState<
    Map<string, Record<string, string>>
  >(new Map());
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const triggerRef = useRef<HTMLInputElement>(null);
  const [searchPanelOpen, setSearchPanelOpen] = useState(false);
  const [searchPanelPosition, setSearchPanelPosition] = useState<
    ReturnType<typeof commercialSearchPanelPosition> | undefined
  >();
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  useLayoutEffect(() => {
    if (!wideCommercial || !searchPanelOpen) return;
    const updatePosition = () => {
      const anchor = triggerRef.current?.getBoundingClientRect();
      if (!anchor) return;
      setSearchPanelPosition(
        commercialSearchPanelPosition(
          window.innerWidth,
          window.innerHeight,
          anchor,
        ),
      );
    };
    updatePosition();
    const observer = new ResizeObserver(updatePosition);
    if (triggerRef.current) observer.observe(triggerRef.current);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [wideCommercial, searchPanelOpen]);
  const invalidateSearch = () => {
    generation.current += 1;
    clearTimeout(debounce.current);
    setQuery(null);
    setProducts([]);
    setImages(new Map());
    loadedImages.current.clear();
    setLocalizedPowerSupplies(new Map());
    detailsPending.current = undefined;
    pickWhenReady.current = null;
    setActiveIndex(-1);
    setLoading(false);
    setSearchError(false);
    selecting.current = false;
  };
  const searchProducts = (value: string, immediate = false) => {
    invalidateSearch();
    const text = value.trim();
    if (!text || composing.current || manualEntry) return;
    const version = generation.current;
    setSearchPanelOpen(true);
    setLoading(true);
    if (immediate) setQuery({ text, version });
    else debounce.current = setTimeout(() => setQuery({ text, version }), 250);
  };
  useEffect(
    () => () => {
      generation.current += 1;
      clearTimeout(debounce.current);
    },
    [],
  );
  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const current = () =>
      !controller.signal.aborted && generation.current === query.version;
    createSanityCatalogSource()
      // Products not shown on the website are still in the CRM's library.
      .getPage(
        { search: query.text, includeUnpublished: true },
        controller.signal,
      )
      .then(async (page) => {
        if (!current()) return;
        const pending = boundedWebsiteDetails(page.products, controller.signal);
        detailsPending.current = pending;
        setProducts(page.products);
        setActiveIndex(page.products.length ? 0 : -1);
        setLoading(false);
        if (pickWhenReady.current === query.text) {
          pickWhenReady.current = null;
          const exact = exactSkuMatch(page.products, query.text);
          if (exact) void select(exact, page.products);
        }
        // Text candidates do not wait for optional website image/packing metadata.
        const details = await pending.catch(() => undefined);
        if (current() && details) {
          setImages(details.images);
          setLocalizedPowerSupplies(details.localizedPowerSupplies);
        }
      })
      .catch(() => {
        if (current()) {
          setProducts([]);
          setLoading(false);
          setSearchError(true);
        }
      });
    return () => controller.abort();
  }, [query]);
  useEffect(() => {
    if (activeIndex >= 0)
      optionRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);
  const select = async (
    product: SanityCatalogProduct,
    shown: SanityCatalogProduct[] = products,
  ) => {
    if (
      selecting.current ||
      !shown.some((candidate) => candidate.id === product.id)
    )
      return;
    selecting.current = true;
    const version = generation.current;
    const pendingDetails = detailsPending.current;
    clearTimeout(debounce.current);
    const importMachineSpecifications =
      specificationMode === "machines-only" &&
      shouldImportProductSpecifications("quote", product);
    const procurementPacking =
      captureQuotePacking || capturePacking
        ? await loadProductProcurementOverlay(
            [product],
            createSupabaseProcurementOverlayClient(),
          )
            .then((overlay) => overlay.get(product.id))
            .catch(() => undefined)
        : undefined;
    const selectedDetails = await pendingDetails?.catch(() => undefined);
    if (generation.current !== version) return;
    onSelected(
      createItemSnapshot(
        product,
        loadedImages.current.get(product.id) ??
          catalogThumbnailImageCandidates(
            product,
            selectedDetails?.images.get(product.id) ?? images.get(product.id),
          )[0],
        {
          documentLanguage,
          localizedPowerSupply:
            selectedDetails?.localizedPowerSupplies.get(product.id) ??
            localizedPowerSupplies.get(product.id),
          includeSpecification:
            specificationMode === "all" || importMachineSpecifications,
          procurementPacking,
          includeUnit,
          includeCartonWeight: capturePacking,
        },
      ),
    );
    setSearch(product.sku ?? "");
    invalidateSearch();
    setSearchPanelOpen(false);
  };
  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (
      event.nativeEvent.isComposing ||
      event.keyCode === 229 ||
      composing.current
    ) {
      if (event.key === "Enter") event.stopPropagation();
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
    }
    if (event.repeat && event.key === "Enter") return;
    if (
      event.key === "Enter" &&
      onManualEntryChange &&
      (manualEntry ||
        (query?.text === search.trim() &&
          !loading &&
          !searchError &&
          !products.length))
    ) {
      const value = search.trim();
      if (value) onManualSku(value, true);
      return;
    }
    if (
      event.key === "Enter" &&
      !query &&
      sku.trim() &&
      search.trim() === sku.trim() &&
      onAdvance
    ) {
      onAdvance();
      return;
    }
    if (event.key === "ArrowDown" && products.length) {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, products.length - 1));
    } else if (event.key === "ArrowUp" && products.length) {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter" && search.trim() !== query?.text) {
      // Enter before results arrive: pick the exact SKU once they do.
      searchProducts(search, true);
      pickWhenReady.current = search.trim();
    } else if (event.key === "Enter" && loading) {
      pickWhenReady.current = search.trim();
    } else if (event.key === "Enter" && activeIndex >= 0 && searchPanelOpen) {
      void select(products[activeIndex]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      invalidateSearch();
      setSearchPanelOpen(false);
    }
  };
  const commitManualSku = () => {
    const next = search.trim();
    if (!selecting.current && next && next !== sku) onManualSku(next);
  };
  const searchButton = (
    <button
      type="button"
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        searchProducts(search, true);
      }}
    >
      搜索
    </button>
  );
  const clearButton = (
    <button
      type="button"
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        setSearch("");
        onSearchChange?.("");
        invalidateSearch();
        setSearchPanelOpen(false);
      }}
    >
      清空
    </button>
  );
  const results = searchPanelOpen &&
    (loading || query || products.length > 0) && (
      <ul
        className="max-h-80 w-full overflow-y-auto rounded border bg-background shadow-md"
        style={{ maxHeight: 320, overflowY: "auto" }}
      >
        {loading && <li className="p-2">正在搜索产品…</li>}
        {!loading && !products.length && (
          <li className="p-2">
            {searchError ? "产品搜索失败，请重试" : "未找到匹配产品"}
          </li>
        )}
        {products.map((product, index) => {
          return (
            <li key={product.id}>
              <button
                type="button"
                ref={(element) => {
                  optionRefs.current[index] = element;
                }}
                aria-selected={activeIndex === index}
                className={`flex h-14 w-full items-center gap-2 px-2 py-1 text-left hover:bg-muted ${activeIndex === index ? "bg-muted" : ""}`}
                style={{ height: 56, boxSizing: "border-box" }}
                onMouseEnter={() => setActiveIndex(index)}
                onMouseDown={(event) => {
                  // Keep focus in the lookup until click selects the catalog
                  // product. Otherwise blur commits it as a manual SKU.
                  event.preventDefault();
                }}
                onClick={() => void select(product)}
              >
                <ProductCandidateImage
                  sku={product.sku ?? product.id}
                  candidates={catalogThumbnailImageCandidates(
                    product,
                    images.get(product.id),
                  )}
                  websiteUrl={images.get(product.id)}
                  alt=""
                  sizeClassName="shrink-0"
                  sizePx={44}
                  onLoaded={(url) => {
                    if (generation.current === query?.version)
                      loadedImages.current.set(product.id, url);
                  }}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate whitespace-nowrap">
                    <strong>{product.sku}</strong> ·{" "}
                    {product.name?.zh ?? product.name?.en ?? "未命名产品"}
                    {product.isPublished === false && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        未上架
                      </span>
                    )}
                  </span>
                  {productText(product, "zh").specification && (
                    <span className="block truncate whitespace-nowrap text-xs text-muted-foreground">
                      {productText(product, "zh").specification}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    );
  return (
    <div
      className={
        wideCommercial ? "relative w-full min-w-0" : "relative min-w-48"
      }
    >
      <input
        aria-label="搜索 SKU 或产品"
        ref={(element) => {
          triggerRef.current = element;
          if (typeof inputRef === "function") inputRef(element);
          else if (inputRef) inputRef.current = element;
        }}
        className="w-full rounded border p-1"
        value={search}
        onFocus={() => setSearchPanelOpen(true)}
        onChange={(event) => {
          setSearch(event.target.value);
          onSearchChange?.(event.target.value);
          searchProducts(event.target.value);
        }}
        onCompositionStart={() => {
          composing.current = true;
          invalidateSearch();
        }}
        onCompositionEnd={(event) => {
          composing.current = false;
          searchProducts(event.currentTarget.value);
        }}
        onKeyDown={handleInputKeyDown}
        onPaste={(event) => {
          if (!onPasteSkus) return;
          const skus = pastedSkus(event.clipboardData.getData("text"));
          if (skus.length < 2) return;
          event.preventDefault();
          invalidateSearch();
          setSearchPanelOpen(false);
          onPasteSkus(skus);
        }}
        onBlur={() => {
          // Leaving the box on an exact library SKU links that product,
          // instead of keeping only the typed text.
          const exact =
            !manualEntry && !loading && query?.text === search.trim()
              ? exactSkuMatch(products, search)
              : undefined;
          if (exact) void select(exact);
          else commitManualSku();
          if (!selecting.current) invalidateSearch();
          setSearchPanelOpen(false);
        }}
        placeholder={manualEntry ? "输入货号，按 Enter" : "SKU / 产品名称"}
      />
      <div
        className={
          // A saved row's search/clear links stay out of the way until the
          // row is hovered or the SKU box is in use.
          sku
            ? "flex flex-wrap gap-x-2 text-sm opacity-0 transition-opacity group-hover/line:opacity-100 group-focus-within/line:opacity-100"
            : "flex flex-wrap gap-x-2 text-sm"
        }
      >
        {!manualEntry && searchButton}
        {onManualEntryChange && (
          <button
            type="button"
            aria-pressed={manualEntry}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              invalidateSearch();
              onManualEntryChange(!manualEntry);
              triggerRef.current?.focus();
            }}
          >
            手工录入
          </button>
        )}
        {clearButton}
      </div>
      {!wideCommercial && results && (
        <div className="absolute z-20 mt-1 w-full">{results}</div>
      )}
      {wideCommercial &&
        searchPanelOpen &&
        searchPanelPosition &&
        results &&
        createPortal(
          <div
            role="listbox"
            aria-label="产品搜索结果"
            className="fixed z-[100] overflow-hidden"
            style={searchPanelPosition}
          >
            {results}
          </div>,
          document.body,
        )}
    </div>
  );
}
