/** Read-only catalog contract. Older CRM tabs may still send includeUnpublished. */
export type CatalogCursor = {
  skuSort: string;
  id: string;
  rank: number;
  searchKey: string;
};
export type CatalogFilter = {
  search: string;
  includeUnpublished: boolean;
  after?: CatalogCursor;
};
export const catalogPageSize = 50;
export const catalogSearchKey = (search: string, includeUnpublished: boolean) =>
  `${includeUnpublished ? "all" : "published"}:${search.trim().toLowerCase()}`;
// Deliberately identical normalization on both sides of the query boundary.
const separators = ["-", "_", " ", "\t", "\r", "\n", "\u00a0", "\u3000"];
export const canonicalSkuSearch = (value: string) =>
  separators.reduce(
    (text, separator) => text.split(separator).join(""),
    value.toLowerCase(),
  );

type Localized = Record<string, string>;
export type CatalogCategory = {
  _id?: string;
  title?: Localized;
  slug?: { current?: string };
  parent?: CatalogCategory;
};
export type StorefrontRecord = {
  _id: string;
  sku: string;
  name: Localized;
  category: CatalogCategory;
  images: Array<{ url: string }>;
  colors?: Array<{ name: Localized; image: { url: string } }>;
  parameters?: Array<{ label: Localized; value: Localized }>;
  moqQuantity?: number;
  moqUnit?: Localized;
  cartonQty?: number;
  packaging?: Localized;
  powerSupply?: Localized;
  isPublished: true;
};
