import {
  createSanityProductSource,
  type SanityProductMatch,
} from "./sanityProductSource";
import { sanityProductImageUrls } from "./websiteProductImages";

import { createSanityCatalogSource } from "./sanityCatalogSource";
type SanityRecord = {
  _id: string;
  sku: string;
  name?: Record<string, string>;
  images?: Array<{ url?: string }>;
  parameters?: Array<{
    label?: Record<string, string>;
    value?: Record<string, string>;
  }>;
  category?: { _ref?: string; title?: string };
  moqQuantity?: number;
  moqUnit?: Record<string, string>;
  packaging?: Record<string, string>;
  cartonQty?: number;
  powerSupply?: Record<string, string>;
  isPublished?: boolean;
  sortOrder?: number;
  colors?: unknown;
};

export const mapRomikuSanityRecord = (
  record: unknown,
): SanityProductMatch | null => {
  const value = record as SanityRecord;
  if (!value?._id || !value.sku) return null;
  return {
    sanityProductId: value._id,
    sku: value.sku,
    title: value.name?.en ?? value.name?.zh,
    imageUrl: sanityProductImageUrls(value.images)[0],
    parameters: value.parameters,
    category: value.category,
    moqQuantity: value.moqQuantity,
    moqUnit: value.moqUnit,
    packaging: value.packaging,
    cartonQty: value.cartonQty,
    powerSupply: value.powerSupply,
    isPublished: value.isPublished,
    sortOrder: value.sortOrder,
    colors: value.colors,
  };
};

export const createRomikuSanityProductSource = () =>
  createSanityProductSource({
    lookupBySku: async (sku) => {
      const page = await createSanityCatalogSource().getPage({
        search: sku,
        includeUnpublished: false,
      });
      const matches = page.products.filter(
        (product) => product.isPublished && product.sku === sku,
      );
      return matches.length === 1 ? matches[0] : null;
    },
    mapRecord: mapRomikuSanityRecord,
  });
