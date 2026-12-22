import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import endpoint from "../api/product-catalog";

const request = (path = "") =>
  new Request(`https://crm.example.test/api/product-catalog${path}`);

import { indexSnapshot, catalogPage } from "./storefrontCatalog";
const item = (sku: string) => ({
  _id: "old-" + sku,
  sku,
  name: { zh: "美甲灯" },
  images: [
    {
      url: "https://www.romiku.com/media/products/1234567890abcdef12345678.webp",
    },
  ],
  category: { title: { en: "Lamp" }, parent: { title: { es: "Máquinas" } } },
  isPublished: true as const,
});
const data = (result: ReturnType<typeof item>[]) => ({
  version: 1,
  count: result.length,
  result,
  revision: "123456789abc",
});
describe("product catalog API", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("STOREFRONT_CATALOG_KEY", "test-key");
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("loads the preview snapshot only from the isolated Supabase project", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("SUPABASE_URL", "https://ciwaibtotispazfviims.supabase.co");
    vi.stubEnv("SUPABASE_SECRET_KEY", "only-for-preview");
    vi.stubEnv("STOREFRONT_CATALOG_KEY", "");
    fetchMock.mockResolvedValueOnce(Response.json(data([item("A1")])));
    const { loadCatalog } = await import("./storefrontCatalog");
    expect((await loadCatalog()).bySku.has("A1")).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://ciwaibtotispazfviims.supabase.co/storage/v1/object/authenticated/romiku-preview-catalog/published.json",
      expect.objectContaining({
        headers: { apikey: "only-for-preview" },
        redirect: "error",
      }),
    );
  });

  it("never sends preview credentials to production or falls back to its catalog", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("SUPABASE_URL", "https://vddjodsbmuarshnytyvb.supabase.co");
    vi.stubEnv("SUPABASE_SECRET_KEY", "only-for-preview");
    const { loadCatalog } = await import("./storefrontCatalog");
    await expect(loadCatalog()).rejects.toThrow(
      "preview_catalog_not_configured",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects partial, ambiguous, or unpublished catalogs", () => {
    for (const broken of [
      data([]),
      data([item("X"), item("X")]),
      { ...data([item("X")]), count: 2 },
      {
        ...data([item("X")]),
        result: [{ ...item("X"), isPublished: false as unknown as true }],
      },
      data([{ ...item("X"), images: [{ url: "https://invalid.example/" }] }]),
    ])
      expect(() => indexSnapshot(broken)).toThrow();
  });

  it("keeps exact SKUs ahead of partial matches and searches localized ancestors", () => {
    const snapshot = indexSnapshot(
      data(["SUNF21", "F-21", "F21-R", "F21"].map(item)),
    );
    const page = (search: string) =>
      catalogPage(snapshot, { search, includeUnpublished: false });
    expect(page("F21").map((p) => p.sku)).toEqual([
      "F21",
      "F-21",
      "F21-R",
      "SUNF21",
    ]);
    expect(page("máquinas")).toHaveLength(4);
    expect(page("美甲灯")).toHaveLength(4);
    expect(page("F21#")).toHaveLength(0);
  });

  it("covers every row over ranked 50-item cursor pages without duplicates", () => {
    const snapshot = indexSnapshot(
      data(Array.from({ length: 2107 }, (_, i) => item("X" + i))),
    );
    const filter = { search: "X", includeUnpublished: false };
    const seen = new Set();
    let page = catalogPage(snapshot, filter);
    for (let i = 0; page.length && i < 50; i++) {
      const visible = page.slice(0, 50);
      for (const product of visible) {
        expect(seen.has(product.sku)).toBe(false);
        seen.add(product.sku);
      }
      const last = visible.at(-1)!;
      page = catalogPage(snapshot, {
        ...filter,
        after: {
          skuSort: last.sku,
          id: last._id,
          rank: last._catalogRank,
          searchKey: "published:x",
        },
      });
    }
    expect(seen.size).toBe(2107);
  });

  it("retries failures, coalesces reads and never sends browser input or secrets downstream", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response("error", { status: 503 }))
      .mockResolvedValueOnce(Response.json(data([item("A1")])));
    expect((await endpoint.fetch(request())).status).toBe(502);
    const [res, other] = await Promise.all([
      endpoint.fetch(
        request("?search=A1&includeUnpublished=true&query=override"),
      ),
      endpoint.fetch(request("?search=f21")),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe(
      "https://www.romiku.com/api/storefront-catalog.php",
    );
    expect(res.headers.get("x-catalog-revision")).toBe("123456789abc");
    expect(await res.json()).toEqual({
      result: [{ ...item("A1"), _catalogRank: 0 }],
    });
    expect(await other.json()).toEqual({ result: [] });
  });

  it("rejects every non-GET request before it reaches the storefront", async () => {
    const response = await endpoint.fetch(
      new Request("https://crm.example.test/api/product-catalog", {
        method: "POST",
      }),
    );

    expect(response.status).toBe(405);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("validates cursor pairs and the fixed page size", async () => {
    const cursorOnly = await endpoint.fetch(request("?cursorSku=RMK-100"));
    const invalidSize = await endpoint.fetch(request("?pageSize=100"));

    expect(cursorOnly.status).toBe(400);
    expect(invalidSize.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

it("binds continuation to its search and rejects mismatches without upstream requests", async () => {
  const upstream = vi.fn();
  vi.stubGlobal("fetch", upstream);
  try {
    const response = await endpoint.fetch(
      request(
        "?search=ABC&cursorSku=ABC&cursorId=id&cursorRank=0&cursorSearch=published%3Aother",
      ),
    );
    expect(response.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each([
  "?cursorId=id&cursorRank=0&cursorSearch=published%3A",
  "?cursorSku=&cursorId=id&cursorRank=9&cursorSearch=published%3A",
  "?search=A&search=B",
])("rejects malformed bounded cursor/parameters %s", async (path) => {
  const upstream = vi.fn();
  vi.stubGlobal("fetch", upstream);
  try {
    expect((await endpoint.fetch(request(path))).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("returns only unambiguous exact matches for a catalog batch", async () => {
  const { catalogBatch } = await import("./storefrontCatalog");
  const snapshot = indexSnapshot(
    data(["AA", "aa", "AA-1", "B", "C"].map(item)),
  );
  expect(
    catalogBatch(snapshot, ["aa", "aa1", "b", "b", "missing"]).map(
      (x) => x.sku,
    ),
  ).toEqual(["B"]);
});
it("rejects invalid catalog batch parameters before any upstream call", async () => {
  for (const q of [
    "?sku=",
    "?sku=X&search=Y",
    "?" + Array(51).fill("sku=X").join("&"),
  ])
    expect((await endpoint.fetch(request(q))).status).toBe(400);
});
