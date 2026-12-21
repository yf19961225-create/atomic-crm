import type { RaRecord } from "ra-core";
import { exactSkuMatch } from "../commercial/ProductLibraryLookup";
import { productText } from "../commercial/productLanguage";
import { createSanityCatalogSource } from "../products/sanityCatalogSource";
import { sanityProductImageUrls } from "../products/websiteProductImages";

const blank = (value: unknown) => value == null || String(value).trim() === "";

/** True when a production line is missing its name, specification or image. */
export const lineHasBlanks = (line: RaRecord) => {
  const product = (line.product_snapshot ?? {}) as Record<string, unknown>;
  return (
    !!line.sku &&
    (blank(product.name) ||
      blank(product.specification) ||
      blank(product.image_url))
  );
};

/**
 * Fills only blank fields of production lines. The specification always comes
 * from the line's own order item (the order is where it is written by hand);
 * name and image come from the product library (read only) for the one
 * product whose SKU matches exactly. Filled values stay in this production
 * order's own snapshot; nothing is written to the order or the library.
 */
export async function fillBlanksFromLibrary(
  lines: RaRecord[],
  orderItems: RaRecord[] = [],
) {
  const orderSpec = (line: RaRecord) => {
    const source = orderItems.find((i) => i.id === line.source_order_item_id);
    const spec = (source?.product_snapshot as Record<string, unknown>)
      ?.specification;
    return blank(spec) ? undefined : String(spec);
  };
  const source = createSanityCatalogSource();
  const skus = [
    ...new Set(lines.filter(lineHasBlanks).map((l) => String(l.sku))),
  ];
  const found = new Map(
    await Promise.all(
      skus.map(async (sku) => {
        const page = await source
          .getPage({ search: sku, includeUnpublished: false })
          .catch(() => undefined);
        return [sku, page && exactSkuMatch(page.products, sku)] as const;
      }),
    ),
  );
  let filled = 0;
  const next = lines.map((line) => {
    if (!lineHasBlanks(line)) return line;
    const product = found.get(String(line.sku));
    const snapshot = (line.product_snapshot ?? {}) as Record<string, unknown>;
    const name = product ? productText(product, "zh").name : "";
    const image = product
      ? sanityProductImageUrls(product.images)[0]
      : undefined;
    const specification = orderSpec(line);
    const patch = {
      ...(blank(snapshot.name) && name ? { name } : {}),
      ...(blank(snapshot.specification) && specification
        ? { specification }
        : {}),
      ...(blank(snapshot.image_url) && image ? { image_url: image } : {}),
    };
    if (!Object.keys(patch).length) return line;
    filled += 1;
    return { ...line, product_snapshot: { ...snapshot, ...patch } };
  });
  return { lines: next, filled, missing: skus.filter((s) => !found.get(s)) };
}

/** Read-only: the image of the one library product whose SKU matches exactly. */
export async function libraryImageUrl(sku: string) {
  if (!sku) return undefined;
  const page = await createSanityCatalogSource()
    .getPage({ search: sku, includeUnpublished: false })
    .catch(() => undefined);
  const product = page && exactSkuMatch(page.products, sku);
  return product ? sanityProductImageUrls(product.images)[0] : undefined;
}
