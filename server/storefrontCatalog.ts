import { serverSupabaseTarget } from "../supabase/functions/_shared/deploymentTarget.js";
import { supabaseServerAuthHeaders } from "./supabaseServerAuth.js";
import {
  canonicalSkuSearch,
  catalogPageSize,
  type CatalogFilter,
  type CatalogCategory,
  type StorefrontRecord,
} from "../shared/productCatalogQuery.js";

const source = "https://www.romiku.com/api/storefront-catalog.php";

type Snapshot = {
  revision: string;
  bySku: Map<string, StorefrontRecord>;
  byFoldedSku: Map<string, StorefrontRecord | null>;
  entries: Array<{
    record: StorefrontRecord;
    canonical: string;
    terms: string[];
  }>;
};

export function indexSnapshot(data: {
  version: number;
  revision: string;
  count: number;
  result: StorefrontRecord[];
}): Snapshot {
  if (
    data?.version !== 1 ||
    !/^[a-f0-9]{12}$/.test(data.revision) ||
    !Array.isArray(data.result) ||
    !data.result.length ||
    data.count !== data.result.length
  )
    throw new Error("invalid_catalog_snapshot");
  const bySku = new Map<string, StorefrontRecord>();
  const byFoldedSku = new Map<string, StorefrontRecord | null>();
  const ids = new Set<string>();
  const entries = data.result.map((record) => {
    if (
      !record?.sku ||
      !record._id ||
      record.isPublished !== true ||
      bySku.has(record.sku) ||
      ids.has(record._id) ||
      !record.images?.length ||
      !record.images.every((image) =>
        /^https:\/\/www\.romiku\.com\/media\/products\/[a-f0-9]{24}\.webp$/.test(
          image.url,
        ),
      )
    )
      throw new Error("invalid_catalog_record");
    bySku.set(record.sku, record);
    const folded = record.sku.trim().toUpperCase();
    byFoldedSku.set(folded, byFoldedSku.has(folded) ? null : record);
    ids.add(record._id);
    const terms = Object.values(record.name ?? {});
    for (
      let category: CatalogCategory | undefined = record.category;
      category;
      category = category.parent
    )
      terms.push(...Object.values(category.title ?? {}));
    return {
      record,
      canonical: canonicalSkuSearch(record.sku),
      terms: terms.map((s) => s.toLowerCase()),
    };
  });
  return { revision: data.revision, bySku, byFoldedSku, entries };
}

/** Exact, unique SKU matches only. Keep separators and leading zeroes. */
export function catalogBatch(snapshot: Snapshot, skus: string[]) {
  const keys = new Set(skus.map((s) => s.trim().toUpperCase()));
  return Array.from(keys).flatMap((key) => snapshot.byFoldedSku.get(key) ?? []);
}

function catalogRequest() {
  if (process.env.VERCEL_ENV === "preview") {
    // A preview must not receive the storefront key or query a live CRM.
    const get = (name: string) => process.env[name];
    const origin = serverSupabaseTarget(get);
    const headers = supabaseServerAuthHeaders(get);
    if (!origin || !headers) throw new Error("preview_catalog_not_configured");
    return {
      url:
        origin +
        "/storage/v1/object/authenticated/romiku-preview-catalog/published.json",
      headers,
    };
  }
  const key = process.env.STOREFRONT_CATALOG_KEY;
  if (!key) throw new Error("catalog_not_configured");
  return { url: source, headers: { "X-Romiku-Catalog-Key": key } };
}

async function download() {
  const { url, headers } = catalogRequest();
  const response = await fetch(url, {
    method: "GET",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
    headers,
  });
  if (!response.ok) throw new Error("catalog_unavailable");
  return indexSnapshot(await response.json());
}

// Per server instance, bounded lifetime. A partial or failed read never replaces
// the last complete generation. No failover to the retired product master.
let cache: { value: Snapshot; until: number } | undefined;
let loading: Promise<Snapshot> | undefined;
export async function loadCatalog() {
  if (cache && Date.now() < cache.until) return cache.value;
  loading ??= download()
    .then((value) => {
      cache = { value, until: Date.now() + 30000 };
      return value;
    })
    .finally(() => {
      loading = undefined;
    });
  return loading;
}

export function catalogPage(snapshot: Snapshot, filter: CatalogFilter) {
  const raw = filter.search.trim().toLowerCase(),
    key = canonicalSkuSearch(raw);
  const after = filter.after;
  const results = [];
  for (const { record, canonical, terms } of snapshot.entries) {
    const { sku, _id } = record;
    let rank: number;
    if (!raw || sku.toLowerCase() === raw) rank = 0;
    else if (key && key === canonical) rank = 1;
    else if (key && canonical.startsWith(key)) rank = 2;
    else if (key && canonical.includes(key)) rank = 3;
    else if (terms.some((term) => term.includes(raw))) rank = 4;
    else continue;
    if (
      after &&
      (rank < after.rank ||
        (rank === after.rank &&
          (sku < after.skuSort || (sku === after.skuSort && _id <= after.id))))
    )
      continue;
    results.push({ ...record, _catalogRank: rank });
  }
  // Use the very same binary string order for comparisons and continuation.
  return results
    .sort(
      (a, b) =>
        a._catalogRank - b._catalogRank ||
        (a.sku < b.sku
          ? -1
          : a.sku > b.sku
            ? 1
            : a._id < b._id
              ? -1
              : a._id > b._id
                ? 1
                : 0),
    )
    .slice(0, catalogPageSize + 1);
}
