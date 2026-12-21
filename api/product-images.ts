import { loadCatalog } from "../server/storefrontCatalog.js";
const maxSkus = 50;
const parseSkus = (url: URL) => {
  const values = url.searchParams.getAll("skus");
  if (values.length !== 1) return null;
  const skus = values[0].split(",");
  if (
    !skus.length ||
    skus.length > maxSkus ||
    skus.some((sku) => !sku || sku.length > 100) ||
    new Set(skus).size !== skus.length
  )
    return null;
  return skus;
};

const reject = (status: number, error: string, headers?: HeadersInit) =>
  Response.json(
    { error },
    { status, headers: { "Cache-Control": "no-store", ...headers } },
  );

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== "GET")
      return reject(405, "method_not_allowed", { Allow: "GET" });
    const skus = parseSkus(new URL(request.url));
    if (!skus) return reject(400, "invalid_skus");

    try {
      const catalog = await loadCatalog();
      const images: Record<string, string> = Object.create(null);
      const powerSupplies: Record<
        string,
        Record<string, string>
      > = Object.create(null);
      for (const sku of skus) {
        const product = catalog.bySku.get(sku);
        if (!product) continue;
        images[sku] = product.images[0].url;
        if (product.powerSupply && Object.keys(product.powerSupply).length)
          powerSupplies[sku] = product.powerSupply;
      }
      return Response.json(
        { images, powerSupplies },
        {
          headers: {
            "Cache-Control": "private, no-store",
            "X-Catalog-Revision": catalog.revision,
          },
        },
      );
    } catch {
      return reject(502, "website_images_unavailable");
    }
  },
};
