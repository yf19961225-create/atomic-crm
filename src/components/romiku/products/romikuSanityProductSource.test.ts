import { describe, expect, it, vi, afterEach } from "vitest";
import {
  mapRomikuSanityRecord,
  createRomikuSanityProductSource,
} from "./romikuSanityProductSource";

describe("ROMIKU Sanity mapping", () => {
  it("uses the first valid image URL when earlier Sanity image entries are empty", () => {
    expect(
      mapRomikuSanityRecord({
        _id: "product-second",
        sku: "IMG-2",
        images: [{ url: "" }, { url: "https://cdn.example.test/second.jpg" }],
      })?.imageUrl,
    ).toBe("https://cdn.example.test/second.jpg");
  });
  it("maps the configured product shape without copying a product master", () => {
    const mapped = mapRomikuSanityRecord({
      _id: "product-005",
      sku: "005",
      name: { en: "Storage box", zh: "收纳箱" },
      images: [{ url: "https://example.test/005.jpg" }],
      parameters: [{ label: { en: "Material" }, value: { en: "PP" } }],
      category: { _ref: "category-storage", title: { en: "Storage Box" } },
      moqQuantity: 64,
      moqUnit: { en: "PCS" },
      packaging: { en: "OPP Bag" },
      cartonQty: 32,
      powerSupply: {},
      isPublished: true,
      sortOrder: 1,
      colors: [],
    });

    expect(mapped).toMatchObject({
      sanityProductId: "product-005",
      sku: "005",
      title: "Storage box",
      imageUrl: "https://example.test/005.jpg",
      parameters: [{ label: { en: "Material" }, value: { en: "PP" } }],
      category: { _ref: "category-storage" },
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  it("only links an exact current SKU, even when the legacy ID differs", async () => {
    const fetcher = vi.fn(async () =>
      Response.json({
        result: [
          {
            _id: "product-sunc11",
            sku: "QBC11",
            name: { zh: "美甲灯" },
            isPublished: true,
          },
          { _id: "product-f21", sku: "F21", isPublished: false },
          { _id: "product-sunf21", sku: "SUNF21", isPublished: true },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    const source = createRomikuSanityProductSource();
    expect(await source.findBySku("QBC11")).toMatchObject({
      status: "matched",
      product: { sanityProductId: "product-sunc11" },
    });
    expect(await source.findBySku("F21")).toMatchObject({
      status: "unmatched",
    });
    expect(fetcher).toHaveBeenCalledWith(
      expect.stringMatching(
        /^\/api\/product-catalog\?search=QBC11&includeUnpublished=false/,
      ),
    );
  });
});
