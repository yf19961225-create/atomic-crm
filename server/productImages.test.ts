import { afterEach, expect, it, vi } from "vitest";
import productImages from "../api/product-images";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("resolves the 17 previously mismatched SKUs by exact code only", async () => {
  const affected = [
    ["858-S -D", "858-s-d", "858-s-d_main.jpg"],
    ["RDM202-C", "dm-202-c", "dm-202-c_main.jpg"],
    ["SUN SF10MAX", "sun-sf10max", "sunsf10max.jpg"],
    ["SUN SF10MAX-R", "sun-sf10max-r", "sunsf10max-r.jpg"],
    ["SUN SF20MAX", "sun-sf20max", "sunsf20max.jpg"],
    ["SUN SF20MAX-R", "sun-sf20max-r", "sunsf20max-r.jpg"],
    ["SUN SF30MAX", "sun-sf30max", "sunsf30max_main.jpg"],
    ["SUN SF30MAX-R", "sun-sf30max-r", "sunsf30max-r_main.jpg"],
    ["SUN SF40MAX", "sun-sf40max", "sunsf40max_main.jpg"],
    ["SUN SF40MAX-A", "sun-sf40max-a", "sunsf40max-a.jpg"],
    ["SUN SF40MAX-AR", "sun-sf40max-ar", "sunsf40max-ar.jpg"],
    ["SUN SF40MAX-R", "sun-sf40max-r", "sunsf40max-r_main.jpg"],
    ["QBC7PLUS-A", "sunc7plus-a", "qbc7plus-a.jpg"],
    ["QBC7PLUS-B", "sunc7plus-b", "qbc7plus-b.jpg"],
    ["SUNG2", "sung2-usb", "sung2.jpg"],
    ["SUNWY-08 -D", "sunwy-08-d", "sunwy-08-d_main.jpg"],
    ["XSUV-715PLUS -C", "xsuv-715plus-c", "xsuv-715plus--c.jpg"],
  ] as const;

  const result = [...affected.map(([sku]) => sku), "005", "AB144-10#"].map(
    (sku, i) => ({
      sku,
      _id: "old-id-" + i,
      isPublished: true,
      images: [
        {
          url:
            "https://www.romiku.com/media/products/" +
            String(i).padStart(24, "0") +
            ".webp",
        },
      ],
      powerSupply: { zh: "插电" },
    }),
  );
  vi.stubEnv("STOREFRONT_CATALOG_KEY", "test");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        version: 1,
        revision: "1234567890ab",
        count: result.length,
        result,
      }),
    ),
  );
  const endpoint = "https://crm.example.test/api/product-images?skus=";
  const response = await productImages.fetch(
    new Request(
      endpoint +
        encodeURIComponent(
          [
            ...result.map((p) => p.sku),
            "SUN SF30MAX-X",
            "5",
            "__proto__",
            "AB144-10",
            "ab144-10#",
          ].join(","),
        ),
    ),
  );
  const body = await response.json();
  expect(Object.keys(body.images)).toHaveLength(19);
  for (const p of result) {
    expect(body.images[p.sku]).toBe(p.images[0].url);
    expect(body.powerSupplies[p.sku]).toEqual(p.powerSupply);
  }
  for (const bad of [
    "",
    "005,005",
    Array.from({ length: 51 }, (_, i) => String(i)).join(","),
  ])
    expect(
      (await productImages.fetch(new Request(endpoint + bad))).status,
    ).toBe(400);
});

it("rejects writes and malformed SKU lists without fetching", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  expect(
    (
      await productImages.fetch(
        new Request("https://crm.example.test/api/product-images?skus=ABC", {
          method: "POST",
        }),
      )
    ).status,
  ).toBe(405);
  expect(
    (
      await productImages.fetch(
        new Request(
          "https://crm.example.test/api/product-images?skus=005,,006",
        ),
      )
    ).status,
  ).toBe(400);
  expect(fetcher).not.toHaveBeenCalled();
});
