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
 * Reads the product library (read only) for lines with blank name,
 * specification or image, and returns the lines with only those blanks filled
 * from the one product whose SKU matches exactly. Filled text stays in this
 * production order's own snapshot; nothing is written to the library.
 */
export async function fillBlanksFromLibrary(lines: RaRecord[]) {
  const source = createSanityCatalogSource();
  const skus = [
    ...new Set(lines.filter(lineHasBlanks).map((l) => String(l.sku))),
  ];
  const found = new Map(
    await Promise.all(
      skus.map(async (sku) => {
        const page = await source
          .getPage({ search: sku, includeUnpublished: true })
          .catch(() => undefined);
        return [sku, page && exactSkuMatch(page.products, sku)] as const;
      }),
    ),
  );
  let filled = 0;
  const next = lines.map((line) => {
    const product = found.get(String(line.sku));
    if (!product || !lineHasBlanks(line)) return line;
    const snapshot = (line.product_snapshot ?? {}) as Record<string, unknown>;
    const text = productText(product, "zh");
    const image = sanityProductImageUrls(product.images)[0];
    const patch = {
      ...(blank(snapshot.name) && text.name ? { name: text.name } : {}),
      ...(blank(snapshot.specification) && text.specification
        ? { specification: text.specification }
        : {}),
      ...(blank(snapshot.image_url) && image ? { image_url: image } : {}),
    };
    if (!Object.keys(patch).length) return line;
    filled += 1;
    return { ...line, product_snapshot: { ...snapshot, ...patch } };
  });
  return { lines: next, filled, missing: skus.filter((s) => !found.get(s)) };
}
