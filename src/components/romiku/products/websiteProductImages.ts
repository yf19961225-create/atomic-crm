import type { SanityCatalogProduct } from "./sanityCatalogSource";

const usableImageUrls = (urls: Array<string | undefined>) =>
  [...new Set(urls)].filter((url): url is string => {
    if (!url) return false;
    try {
      return ["http:", "https:"].includes(new URL(url).protocol);
    } catch {
      return false;
    }
  });

export const sanityProductImageUrls = (images?: Array<{ url?: string }>) =>
  usableImageUrls((images ?? []).map((image) => image?.url));

// Keep the selected product's gallery order for exact-SKU image recovery.
export const catalogProductImageCandidates = (
  product: SanityCatalogProduct,
  websiteImageUrl?: string,
) =>
  usableImageUrls([...sanityProductImageUrls(product.images), websiteImageUrl]);

// The catalog thumbnail favors the exact-SKU website image. Keep the
// gallery order unchanged for consumers of catalogProductImageCandidates.
export const catalogThumbnailImageCandidates = (
  product: SanityCatalogProduct,
  websiteImageUrl?: string,
) =>
  usableImageUrls([websiteImageUrl, ...sanityProductImageUrls(product.images)]);

export const loadWebsiteProductDetails = async (
  products: SanityCatalogProduct[],
  signal?: AbortSignal,
) => {
  // Current records carry both fields. Don't fetch a second release while a
  // quotation is being prepared. Older snapshots may only have the SKU.
  if (
    products.every(
      (p) =>
        p.images?.[0]?.url?.startsWith(
          "https://www.romiku.com/media/products/",
        ) || p.images?.[0]?.url?.startsWith(location.origin + "/media/"),
    )
  ) {
    return {
      images: new Map(products.map((p) => [p.id, p.images![0].url!])),
      localizedPowerSupplies: new Map(
        products.flatMap((p) =>
          p.powerSupply ? [[p.id, p.powerSupply] as const] : [],
        ),
      ),
    };
  }
  const skus = [
    ...new Set(
      products.flatMap((product) => (product.sku ? [product.sku] : [])),
    ),
  ];
  if (!skus.length)
    return {
      images: new Map<string, string>(),
      localizedPowerSupplies: new Map<string, Record<string, string>>(),
    };
  const url = `/api/product-images?${new URLSearchParams({ skus: skus.join(",") })}`;
  const response = await (signal ? fetch(url, { signal }) : fetch(url));
  if (!response.ok) throw new Error("website image request failed");
  const body = (await response.json()) as {
    images?: Record<string, string>;
    powerSupplies?: Record<string, Record<string, string>>;
  };
  return {
    images: new Map(
      products.flatMap((product) => {
        const url = product.sku ? body.images?.[product.sku] : undefined;
        return url ? [[product.id, url] as const] : [];
      }),
    ),
    localizedPowerSupplies: new Map(
      products.flatMap((product) => {
        const value = product.sku
          ? body.powerSupplies?.[product.sku]
          : undefined;
        return value ? [[product.id, value] as const] : [];
      }),
    ),
  };
};

export const loadWebsiteProductImages = async (
  products: SanityCatalogProduct[],
) => (await loadWebsiteProductDetails(products)).images;
