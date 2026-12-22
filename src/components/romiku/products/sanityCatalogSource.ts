import {
  type StorefrontRecord,
  type CatalogCategory,
  catalogPageSize,
  catalogSearchKey,
  type CatalogFilter,
} from "../../../../shared/productCatalogQuery";
export { catalogPageSize };
export type { CatalogFilter };
export type SanityCatalogCategory = CatalogCategory;
export type SanityCatalogRecord = {
  _id: string;
  _catalogRank?: number;
  colors?: StorefrontRecord["colors"];
  sku?: string | null;
  name?: Record<string, string>;
  images?: Array<{ url?: string }>;
  category?: SanityCatalogCategory;
  parameters?: Array<{ label?: Record<string, string>; value?: unknown }>;
  moqQuantity?: number;
  moqUnit?: Record<string, string>;
  packaging?: Record<string, string>;
  cartonQty?: number | string;
  powerSupply?: Record<string, string> | null;
  isPublished?: boolean;
};
export type SanityCatalogProduct = Omit<SanityCatalogRecord, "_id"> & {
  id: string;
  skuSort: string;
  isPublished: boolean;
};
const map = (record: SanityCatalogRecord): SanityCatalogProduct => ({
  ...record,
  id: record._id,
  skuSort: record.sku ?? "",
  isPublished: record.isPublished === true,
});
export const mapCatalogPage = (
  records: SanityCatalogRecord[],
  size = catalogPageSize,
  filter: Pick<CatalogFilter, "search" | "includeUnpublished"> = {
    search: "",
    includeUnpublished: false,
  },
) => {
  const products = records.slice(0, size).map(map);
  const last = products.at(-1);
  return {
    products,
    nextCursor:
      records.length > size && last
        ? {
            skuSort: last.skuSort,
            id: last.id,
            rank: last._catalogRank ?? 0,
            searchKey: catalogSearchKey(
              filter.search,
              filter.includeUnpublished,
            ),
          }
        : undefined,
  };
};

export const createSanityCatalogSource = () => ({
  async getPage(filter: CatalogFilter, signal?: AbortSignal) {
    const params = new URLSearchParams({
      search: filter.search,
      includeUnpublished: String(filter.includeUnpublished),
      ...(filter.after
        ? {
            cursorSku: filter.after.skuSort,
            cursorId: filter.after.id,
            cursorRank: String(filter.after.rank),
            cursorSearch: filter.after.searchKey,
          }
        : {}),
      pageSize: String(catalogPageSize),
    });
    const url = `/api/product-catalog?${params}`;
    const response = await (signal ? fetch(url, { signal }) : fetch(url));
    if (!response.ok)
      throw new Error(`Storefront catalog request failed: ${response.status}`);
    const body = (await response.json()) as { result?: SanityCatalogRecord[] };
    return mapCatalogPage(
      (body.result ?? []).filter((record) => record.isPublished !== false),
      catalogPageSize,
      filter,
    );
  },
});

// Keep each GET within both the endpoint's row cap and a bounded URL length.
// Match whole SKUs; partial search ranking must not link a different product.
export async function lookupCatalogSkus(skus: string[]) {
  const chunks: string[] = [];
  let params = new URLSearchParams();
  for (const key of new Set(skus.map((s) => s.trim().toUpperCase()))) {
    if (!key || key.length > 200) continue;
    const pair = new URLSearchParams({ sku: key });
    if (
      params.size >= catalogPageSize ||
      params.toString().length + pair.toString().length > 3500
    ) {
      chunks.push(params.toString());
      params = new URLSearchParams();
    }
    params.append("sku", key);
  }
  if (params.size) chunks.push(params.toString());
  const matches = new Map<string, SanityCatalogProduct | null>();
  const read = async (chunk: string) => {
    const response = await fetch("/api/product-catalog?" + chunk, {
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error("产品目录查询失败");
    const { result } = (await response.json()) as {
      result: SanityCatalogRecord[];
    };
    if (!Array.isArray(result)) throw new Error("产品目录返回异常");
    return result;
  };
  for (let i = 0; i < chunks.length; i += 4) {
    const results = await Promise.all(chunks.slice(i, i + 4).map(read));
    for (const record of results.flat()) {
      const key = record.sku?.trim().toUpperCase();
      if (!key || !record._id || record.isPublished === false) continue;
      matches.set(key, matches.has(key) ? null : map(record));
    }
  }
  return matches;
}
