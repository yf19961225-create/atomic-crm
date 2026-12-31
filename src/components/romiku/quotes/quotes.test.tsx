import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { CoreAdminContext } from "ra-core";
import rawFakeRestDataProvider from "ra-data-fakerest";
import { withAtomicDocuments } from "../commercial/tests/withAtomicDocuments";
const fakeRestDataProvider = (
  ...args: Parameters<typeof rawFakeRestDataProvider>
) => withAtomicDocuments(rawFakeRestDataProvider(...args));
import { orderInquiryItems } from "../inquiries/inquirySavedItems";
import { MemoryRouter, Route, Routes } from "react-router";
import { page, userEvent } from "vitest/browser";
import { romikuRoutes } from "../routes/RomikuRoutes";
import { hasAppDraft } from "../updates/drafts";
import "@/index.css";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());
vi.mock("@/components/atomic-crm/providers/supabase/supabase", () => ({
  getSupabaseClient: () => ({
    rpc,
    from: () => ({
      select: () => ({ or: async () => ({ data: [], error: null }) }),
    }),
  }),
}));
const list = {
  pagination: { page: 1, perPage: 100 },
  sort: { field: "id", order: "ASC" as const },
  filter: {},
};
const defaultQuoteItems = [
  {
    id: "qi",
    quote_id: "q",
    source_website_inquiry_item_id: "i1",
    sku: "A",
    quantity: 100,
    unit_price: 2,
    product_snapshot: { name: "Original snapshot" },
    packing_snapshot: { qty_per_carton: 12 },
  },
];
const setup = async (
  path: string,
  options: {
    quote?: Record<string, unknown>;
    items?: Record<string, unknown>[];
    inquiryItems?: Record<string, unknown>[];
  } = {},
) => {
  await page.viewport(1440, 1000);
  rpc.mockReset().mockResolvedValue({ data: "q", error: null });
  const provider = fakeRestDataProvider({
    romiku_quotes: [
      {
        id: "q",
        document_number: "Q-001",
        status: "pending_quote",
        currency: "USD",
        counterparty_snapshot: { name: "Ana" },
        source_website_inquiry_id: "in",
        freight: 20,
        other_expenses: 15,
        discount: 10,
        terms_snapshot: {},
        ...options.quote,
      },
    ],
    romiku_quote_totals: [],
    romiku_quote_items: options.items ?? defaultQuoteItems,
    romiku_website_inquiries: [
      {
        id: "in",
        document_number: "WI-1",
        customer_name: "Ana",
        email: "ana@example.test",
        status: "new",
        raw_payload: { original: true },
      },
    ],
    romiku_website_inquiry_items: options.inquiryItems ?? [
      {
        id: "i1",
        inquiry_id: "in",
        sku: "A",
        quantity: 100,
        requirement: "White",
      },
      { id: "i2", inquiry_id: "in", sku: "B", quantity: 20 },
    ],
    romiku_website_inquiry_followups: [],
    romiku_formal_customers: [],
    romiku_formal_customer_directory: [],
    romiku_outbound_companies: [],
    sales: [],
  });
  provider.documentCreateFromSource = async (request: {
    sourceId: string;
    selectedItemIds?: string[];
  }) => {
    const response = await rpc("romiku_quote_from_inquiry", {
      inquiry_id: request.sourceId,
      selected_item_ids: request.selectedItemIds,
    });
    return provider.documentSnapshot({
      kind: "quote",
      documentId: response.data,
    });
  };
  const screen = await render(
    <MemoryRouter initialEntries={[path]}>
      <CoreAdminContext dataProvider={provider}>
        <Routes>
          <Route path="/" element={<h1>工作台</h1>} />
          {romikuRoutes}
        </Routes>
      </CoreAdminContext>
    </MemoryRouter>,
  );
  return { screen, provider };
};

it.each([
  "/website-inquiries?record=in",
  "/romiku_website_inquiries",
  "/romiku_website_inquiries/in/show",
])(
  "returns legacy bookmark %s to the dashboard without changing the source",
  async (path) => {
    const { screen, provider } = await setup(path);
    await expect
      .element(screen.getByRole("heading", { name: "工作台" }))
      .toBeVisible();
    expect(rpc).not.toHaveBeenCalled();
    expect(
      (await provider.getOne("romiku_website_inquiries", { id: "in" })).data
        .raw_payload,
    ).toEqual({ original: true });
  },
);

it("edits and removes Quote snapshots while leaving inquiry and customer archives untouched", async () => {
  const { screen, provider } = await setup("/quotes/q");
  const original = (
    await provider.getList("romiku_website_inquiry_items", list)
  ).data;
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  expect(
    (await provider.getOne("romiku_quote_items", { id: "qi" })).data.quantity,
  ).toBe(100);
  await screen.getByText("⋯", { exact: true }).click();
  await screen.getByRole("button", { name: "更多详情", exact: true }).click();
  await screen.getByLabelText("产品名称", { exact: true }).fill("Quoted name");
  await screen.getByLabelText("规格", { exact: true }).fill("Blue finish");
  await screen.getByLabelText("包装", { exact: true }).fill("Carton");
  await screen.getByRole("button", { name: "保存详情", exact: true }).click();
  await screen.getByRole("tab", { name: "条款与费用" }).click();
  await screen
    .getByRole("spinbutton", { name: "其他费用", exact: true })
    .fill("25");
  await screen.getByLabelText("付款条款", { exact: true }).fill("50% deposit");
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  expect(
    (await provider.getOne("romiku_quote_items", { id: "qi" })).data,
  ).toMatchObject({
    source_website_inquiry_item_id: "i1",
    product_snapshot: {
      name: "Quoted name",
      specification: "Blue finish",
    },
    packing_snapshot: { description: "Carton" },
  });
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  await screen.getByText("⋯", { exact: true }).click();
  await screen.getByRole("button", { name: "删除行", exact: true }).click();
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  await expect
    .poll(
      async () =>
        (await provider.getList("romiku_quote_items", list)).data.length,
    )
    .toBe(0);
  expect(
    (await provider.getList("romiku_website_inquiry_items", list)).data,
  ).toEqual(original);
  expect(
    (await provider.getList("romiku_formal_customers", list)).data,
  ).toEqual([]);
});

it("uses the fixed eight Quote columns and saves a manual CBM only on the Quote item", async () => {
  const { screen, provider } = await setup("/quotes/q");
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  for (const header of [
    "No.",
    "货号",
    "产品名称",
    "图片",
    "产品规格",
    "装箱数",
    "单价",
    "CBM",
  ])
    await expect
      .element(screen.getByText(header, { exact: true }))
      .toBeVisible();
  expect(screen.getByText("总数量", { exact: true }).all()).toHaveLength(0);
  expect(screen.getByText("总金额", { exact: true }).all()).toHaveLength(0);
  const qtyPerCarton = screen.getByLabelText("Qty/Ctn", { exact: true });
  await expect.element(qtyPerCarton).toHaveAttribute("min", "0");
  await expect.element(qtyPerCarton).toHaveAttribute("step", "any");
  await screen.getByLabelText("CBM", { exact: true }).fill("0.072");
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  expect(
    (await provider.getOne("romiku_quote_items", { id: "qi" })).data
      .packing_snapshot,
  ).toMatchObject({ qty_per_carton: 12, carton_cbm: 0.072 });
});

it("retains decimal Quote CBM values after blur, save, and refresh", async () => {
  const { screen, provider } = await setup("/quotes/q");
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  const cbm = screen.getByLabelText("CBM", { exact: true });
  await cbm.click();
  await userEvent.clear(cbm);
  await userEvent.type(cbm, "0.08");
  await screen.getByText("CBM", { exact: true }).click();
  await expect.element(cbm).toHaveValue(0.08);
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  expect(
    (await provider.getOne("romiku_quote_items", { id: "qi" })).data
      .packing_snapshot,
  ).toMatchObject({ carton_cbm: 0.08 });

  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  const refreshedCbm = screen.getByLabelText("CBM", { exact: true });
  await expect.element(refreshedCbm).toHaveValue(0.08);
  await refreshedCbm.click();
  await userEvent.clear(refreshedCbm);
  await userEvent.type(refreshedCbm, "0.125");
  await screen.getByText("CBM", { exact: true }).click();
  await expect.element(refreshedCbm).toHaveValue(0.125);
  await refreshedCbm.fill("-0.08");
  await screen.getByText("CBM", { exact: true }).click();
  await expect.element(refreshedCbm).toHaveValue(0.125);
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  expect(
    (await provider.getOne("romiku_quote_items", { id: "qi" })).data
      .packing_snapshot,
  ).toMatchObject({ carton_cbm: 0.125 });
});

it("recalculates every populated Quote CNY price when its USD rate changes", async () => {
  const { screen } = await setup("/quotes/q", {
    items: [
      { ...defaultQuoteItems[0], source_cny_unit_price: 67.7 },
      {
        ...defaultQuoteItems[0],
        id: "qj",
        sku: "B",
        source_cny_unit_price: 5,
      },
      {
        ...defaultQuoteItems[0],
        id: "qk",
        sku: "C",
        source_cny_unit_price: 18,
      },
    ],
  });
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByLabelText("启用汇率换算", { exact: true }).click();
  const rate = screen.getByLabelText("USD 汇率", { exact: true });
  await rate.click();
  await userEvent.clear(rate);
  await userEvent.type(rate, "6.7700");
  const usdPrices = screen.getByLabelText("单价(USD)", { exact: true }).all();
  await expect.element(usdPrices[0]).toHaveValue("10.0000");
  await expect.element(usdPrices[1]).toHaveValue("0.7386");
  await expect.element(usdPrices[2]).toHaveValue("2.6588");
  await screen.getByLabelText("USD 汇率", { exact: true }).fill("6.80");
  const repricedUsd = screen.getByLabelText("单价(USD)", { exact: true }).all();
  await expect.element(repricedUsd[0]).toHaveValue("9.9559");
  await expect.element(repricedUsd[1]).toHaveValue("0.7353");
  await expect.element(repricedUsd[2]).toHaveValue("2.6471");
});

it("retains a Quote CNY source price entered before the FX rate", async () => {
  const { screen } = await setup("/quotes/q");
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByLabelText("启用汇率换算", { exact: true }).click();
  await screen.getByLabelText("人民币单价", { exact: true }).fill("5.00");
  await screen.getByLabelText("USD 汇率", { exact: true }).fill("6.77");
  await expect
    .element(screen.getByLabelText("单价(USD)", { exact: true }))
    .toHaveValue("0.7386");
});

it("retains all six allowed FX rate decimals after blur", async () => {
  const { screen } = await setup("/quotes/q");
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByLabelText("启用汇率换算", { exact: true }).click();
  const rate = screen.getByLabelText("USD 汇率", { exact: true });
  await rate.fill("7.024512");
  await screen.getByText("1 USD = X CNY", { exact: true }).click();
  await expect.element(rate).toHaveValue(7.024512);
});

it("persists Quote FX pricing and restores direct USD edits only after FX is disabled", async () => {
  const { screen, provider } = await setup("/quotes/q");
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByLabelText("启用汇率换算", { exact: true }).click();
  await screen.getByLabelText("USD 汇率", { exact: true }).fill("6.77");
  await screen.getByLabelText("人民币单价", { exact: true }).fill("5.00");
  await expect
    .element(screen.getByLabelText("单价(USD)", { exact: true }))
    .toHaveValue("0.7386");
  await screen.getByLabelText("启用汇率换算", { exact: true }).click();
  const directUsdPrice = screen.getByLabelText("单价", { exact: true });
  await expect.element(directUsdPrice).toHaveValue(0.7386);
  await directUsdPrice.fill("0.8000");
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  expect(
    (await provider.getOne("romiku_quotes", { id: "q" })).data,
  ).toMatchObject({
    fx_enabled: false,
    usd_cny_rate: 6.77,
  });
  expect(
    (await provider.getOne("romiku_quote_items", { id: "qi" })).data,
  ).toMatchObject({ source_cny_unit_price: 5, unit_price: 0.8 });
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await expect
    .element(screen.getByLabelText("单价", { exact: true }))
    .toHaveValue(0.8);
  await screen.getByLabelText("启用汇率换算", { exact: true }).click();
  await expect
    .element(screen.getByLabelText("单价(USD)", { exact: true }))
    .toHaveValue("0.7386");
});

it("hides Quote FX controls when the Quote currency is CNY", async () => {
  const { screen } = await setup("/quotes/q", {
    quote: { currency: "CNY", fx_enabled: true, usd_cny_rate: 6.77 },
  });
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  expect(
    screen.getByLabelText("启用汇率换算", { exact: true }).all(),
  ).toHaveLength(0);
  await expect
    .element(screen.getByLabelText("单价", { exact: true }))
    .toBeVisible();
});

it("edits a Quote-only Seller snapshot and disables XLSX export while there are unsaved edits", async () => {
  const { screen, provider } = await setup("/quotes/q");
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await expect
    .element(screen.getByRole("button", { name: "导出 XLSX" }))
    .toBeDisabled();
  await screen
    .getByRole("button", { name: "导出信息 / Document Details" })
    .click();
  await screen
    .getByLabelText("Seller company_name", { exact: true })
    .fill("Saved Quote Seller");
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  expect(
    (await provider.getOne("romiku_quotes", { id: "q" })).data.terms_snapshot,
  ).toMatchObject({
    quote_export: { seller: { company_name: "Saved Quote Seller" } },
  });
});

it("creates a direct Quote and supports adding its own items", async () => {
  const { screen, provider } = await setup("/quotes");
  await screen.getByRole("link", { name: "新建报价单" }).click();
  await screen
    .getByLabelText("采购方名称", { exact: true })
    .fill("Direct buyer");
  await screen.getByRole("button", { name: "创建报价单", exact: true }).click();
  // A new quote opens in editing with the cursor in the new-product SKU box.
  await expect
    .element(screen.getByRole("button", { name: "保存", exact: true }))
    .toBeVisible();
  await expect
    .element(screen.getByLabelText("搜索 SKU 或产品").first())
    .toHaveFocus();
  await screen.getByRole("button", { name: "新增产品行" }).click();
  expect(
    (await provider.getList("romiku_formal_customers", list)).data,
  ).toEqual([]);
});

it("adds one row per pasted SKU, links library matches and flags a repeated SKU", async () => {
  // Arrange
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) =>
      input.startsWith("/api/product-catalog")
        ? new Response(
            JSON.stringify({
              result: [
                {
                  _id: "lib-1",
                  sku: "LIB-1",
                  isPublished: true,
                  name: { zh: "库产品" },
                },
              ],
            }),
          )
        : new Response(JSON.stringify({ images: {}, powerSupplies: {} })),
    ),
  );
  const { screen, provider } = await setup("/quotes/q", { items: [] });
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  const skuBox = screen.getByLabelText("搜索 SKU 或产品").first();
  const clipboard = new DataTransfer();
  clipboard.setData("text/plain", "LIB-1\tignored\r\nNEW-2\r\n\r\nLIB-1\r\n");

  // Act
  skuBox
    .element()
    .dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: clipboard, bubbles: true }),
    );

  // Assert
  await expect
    .element(
      screen.getByText(
        "已添加 3 行。其中 1 个货号在产品库没找到，只填了货号。",
      ),
    )
    .toBeVisible();
  await expect.element(screen.getByText("与第 1 行货号相同")).toBeVisible();
  await expect
    .element(screen.getByLabelText("产品名称 LIB-1").first())
    .toHaveValue("库产品");
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  await expect
    .poll(async () =>
      (await provider.getList("romiku_quote_items", list)).data
        .sort((a, b) => a.position - b.position)
        .map((item) => item.sku),
    )
    .toEqual(["LIB-1", "NEW-2", "LIB-1"]);
});

it("keeps a newly added Quote price blank after save while preserving an explicit zero", async () => {
  const { screen, provider } = await setup("/quotes/q", { items: [] });
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  await screen.getByLabelText("搜索 SKU 或产品").first().fill("NEW-QUOTE");
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  const price = screen.getByLabelText("单价", { exact: true });
  expect((price.element() as HTMLInputElement).value).toBe("");
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  const saved = (await provider.getList("romiku_quote_items", list)).data[0];
  expect(saved).toMatchObject({ unit_price: 0, unit_price_entered: false });
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  expect(
    (
      screen
        .getByLabelText("单价", { exact: true })
        .element() as HTMLInputElement
    ).value,
  ).toBe("");
  await screen.getByLabelText("单价", { exact: true }).fill("0");
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  expect(
    (await provider.getList("romiku_quote_items", list)).data[0],
  ).toMatchObject({
    unit_price: 0,
    unit_price_entered: true,
  });
});

it("leaves a new Quote USD price blank in FX mode until a CNY price is entered", async () => {
  const { screen } = await setup("/quotes/q", { items: [] });
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByLabelText("启用汇率换算", { exact: true }).click();
  await screen.getByLabelText("USD 汇率", { exact: true }).fill("6.77");
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  await screen.getByLabelText("搜索 SKU 或产品").first().fill("FX-NEW");
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  expect(
    (
      screen
        .getByLabelText("人民币单价", { exact: true })
        .element() as HTMLInputElement
    ).value,
  ).toBe("");
  expect(
    (
      screen
        .getByLabelText("单价(USD)", { exact: true })
        .element() as HTMLInputElement
    ).value,
  ).toBe("");
  await screen.getByLabelText("人民币单价", { exact: true }).fill("5.00");
  await expect
    .element(screen.getByLabelText("单价(USD)", { exact: true }))
    .toHaveValue("0.7386");
});

it("keeps products in the first and second draft rows they were entered in", async () => {
  const { screen } = await setup("/quotes/q", { items: [] });
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  const rows = () => [
    ...document.querySelectorAll<HTMLTableRowElement>("table tbody tr"),
  ];
  const sku = (index: number) =>
    rows()[index].querySelector<HTMLInputElement>(
      'input[aria-label="搜索 SKU 或产品"]',
    )?.value;

  // Adding repeatedly reuses the trailing blank.
  await screen.getByRole("button", { name: "新增产品行" }).click();
  await screen.getByRole("button", { name: "新增产品行" }).click();
  expect(rows()).toHaveLength(1);
  await screen.getByLabelText("搜索 SKU 或产品").nth(0).fill("SUN002");
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  expect(rows()).toHaveLength(2);
  expect([sku(0), sku(1)]).toEqual(["SUN002", ""]);

  await screen.getByLabelText("搜索 SKU 或产品").nth(1).fill("G02");
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  expect([sku(0), sku(1), sku(2)]).toEqual(["SUN002", "G02", ""]);

  await screen.getByRole("button", { name: "新增产品行" }).click();
  expect(rows()).toHaveLength(3);
  expect([sku(0), sku(1), sku(2)]).toEqual(["SUN002", "G02", ""]);
});

it("does not move a selected first-row SKU below later empty rows", async () => {
  const { screen } = await setup("/quotes/q", { items: [] });
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  await screen.getByLabelText("搜索 SKU 或产品").first().fill("SUN002");
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  const rows = [
    ...document.querySelectorAll<HTMLTableRowElement>("table tbody tr"),
  ];
  expect(
    rows[0].querySelector<HTMLInputElement>(
      'input[aria-label="搜索 SKU 或产品"]',
    )?.value,
  ).toBe("SUN002");
});

it("keeps actual catalog selections in row one and row two", async () => {
  const catalogFetch = vi.fn((input: string) =>
    Promise.resolve(
      new Response(
        JSON.stringify(
          input.startsWith("/api/product-catalog")
            ? {
                result: [
                  {
                    _id: "sun002",
                    sku: "SUN002",
                    isPublished: true,
                    name: { zh: "SUN002" },
                  },
                  {
                    _id: "g02",
                    sku: "G02",
                    isPublished: true,
                    name: { zh: "G02" },
                  },
                ],
              }
            : { images: {}, powerSupplies: {} },
        ),
      ),
    ),
  );
  vi.stubGlobal("fetch", catalogFetch);
  const { screen } = await setup("/quotes/q", { items: [] });
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  const rows = () => [
    ...document.querySelectorAll<HTMLTableRowElement>("table tbody tr"),
  ];
  const sku = (index: number) =>
    rows()[index].querySelector<HTMLInputElement>(
      'input[aria-label="搜索 SKU 或产品"]',
    )?.value;
  await screen.getByLabelText("搜索 SKU 或产品").first().fill("SUN002");
  expect(catalogFetch).not.toHaveBeenCalled();
  // Enter on an exact library SKU links that product without a second click.
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => sku(0)).toBe("SUN002");
  await expect.element(screen.getByRole("listbox")).not.toBeInTheDocument();
  await screen.getByRole("button", { name: "新增产品行" }).click();
  await screen.getByLabelText("搜索 SKU 或产品").last().fill("G02");
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => [sku(0), sku(1)]).toEqual(["SUN002", "G02"]);
  await expect
    .element(screen.getByLabelText("产品名称 G02"))
    .toHaveValue("G02");
});

it("focuses the one trailing blank without marking the Quote dirty", async () => {
  const { screen } = await setup("/quotes/q");
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  const add = screen.getByRole("button", { name: "新增产品行" });
  await add.click();
  await add.click();
  expect(document.querySelectorAll("table tbody tr")).toHaveLength(2);
  expect(document.activeElement).toBe(
    screen.getByLabelText("搜索 SKU 或产品").last().element(),
  );
  expect(hasAppDraft()).toBe(false);
});

it("continues Enter entry without moving the entered SKU", async () => {
  const { screen } = await setup("/quotes/q", { items: [] });
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  await screen.getByRole("button", { name: "手工录入" }).click();
  await screen.getByLabelText("搜索 SKU 或产品").last().fill("SKU-7");
  await userEvent.keyboard("{Enter}");
  const rows = () => [
    ...document.querySelectorAll<HTMLTableRowElement>("table tbody tr"),
  ];
  expect(rows()[0]?.querySelector('input[value="SKU-7"]')).not.toBeNull();
  expect(
    rows()[1]?.querySelector('input[aria-label="搜索 SKU 或产品"]'),
  ).not.toBeNull();
  await screen.getByLabelText("搜索 SKU 或产品").last().fill("G02");
  await userEvent.keyboard("{Enter}");
  expect(rows()[0]?.querySelector('input[value="SKU-7"]')).not.toBeNull();
  expect(rows()[1]?.querySelector('input[value="G02"]')).not.toBeNull();
  expect(
    rows()[2]?.querySelector('input[aria-label="搜索 SKU 或产品"]'),
  ).not.toBeNull();
});

it("appends after deleting a middle Quote row", async () => {
  const { screen } = await setup("/quotes/q", {
    items: [
      { ...defaultQuoteItems[0], id: "a", sku: "SUN002", position: 1 },
      { ...defaultQuoteItems[0], id: "b", sku: "G02", position: 2 },
      { ...defaultQuoteItems[0], id: "c", sku: "ABC", position: 3 },
    ],
  });
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  await screen.getByLabelText("行操作").nth(1).click();
  await screen.getByRole("button", { name: "删除行", exact: true }).click();
  await screen.getByRole("button", { name: "新增产品行" }).click();
  const rows = [
    ...document.querySelectorAll<HTMLTableRowElement>("table tbody tr"),
  ];
  expect(
    rows.map(
      (row) =>
        row.querySelector<HTMLInputElement>(
          'input[aria-label="搜索 SKU 或产品"]',
        )?.value,
    ),
  ).toEqual(["SUN002", "ABC", ""]);
});

it("appends after a dragged Quote order and saves the reordered products", async () => {
  const { screen, provider } = await setup("/quotes/q", {
    items: [
      { ...defaultQuoteItems[0], id: "a", sku: "SUN002", position: 1 },
      { ...defaultQuoteItems[0], id: "b", sku: "G02", position: 2 },
      { ...defaultQuoteItems[0], id: "c", sku: "ABC", position: 3 },
    ],
  });
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  screen.getByText("⠿ 3", { exact: true }).element().focus();
  await userEvent.keyboard("{Space}{ArrowUp}{ArrowUp}{Space}");
  const rows = () => [
    ...document.querySelectorAll<HTMLTableRowElement>("table tbody tr"),
  ];
  const skus = () =>
    rows().map(
      (row) =>
        row.querySelector<HTMLInputElement>(
          'input[aria-label="搜索 SKU 或产品"]',
        )?.value,
    );
  expect(skus().slice(0, 3)).toEqual(["ABC", "SUN002", "G02"]);
  await screen.getByRole("button", { name: "新增产品行" }).click();
  expect(skus().slice(0, 5)).toEqual(["ABC", "SUN002", "G02", ""]);
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  const persisted = (await provider.getList("romiku_quote_items", list)).data;
  expect(
    persisted
      .sort((a, b) => Number(a.position) - Number(b.position))
      .map((item) => item.sku),
  ).toEqual(["ABC", "SUN002", "G02"]);
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  expect(skus().slice(0, 3)).toEqual(["ABC", "SUN002", "G02"]);
});

it("saves only selected Quote rows and reopens them in visual order", async () => {
  const { screen, provider } = await setup("/quotes/q");
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  const add = screen.getByRole("button", { name: "新增产品行" });
  await add.click();
  await add.click();
  await add.click();
  const rows = () => [
    ...document.querySelectorAll<HTMLTableRowElement>("table tbody tr"),
  ];
  expect(rows()).toHaveLength(2);
  await screen.getByLabelText("搜索 SKU 或产品").last().fill("NEW");
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  expect(rows()[1]?.querySelector('input[value="NEW"]')).not.toBeNull();
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  const persisted = (await provider.getList("romiku_quote_items", list)).data;
  expect(
    persisted
      .sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0))
      .map((row) => row.sku),
  ).toEqual(["A", "NEW"]);
  expect(persisted.find((row) => row.sku === "NEW")?.position).toBe(2);
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("tab", { name: "产品项", exact: true }).click();
  expect(
    rows()
      .slice(0, 2)
      .map(
        (row) =>
          row.querySelector<HTMLInputElement>(
            'input[aria-label="搜索 SKU 或产品"]',
          )?.value,
      ),
  ).toEqual(["A", "NEW"]);
});

it.each([
  "pending_quote",
  "quoted",
  "following_up",
  "customer_no_reply",
  "won",
  "invalid",
])("saves final Quote detail status %s", async (status) => {
  const { screen, provider } = await setup("/quotes/q");

  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("tab", { name: "采购方与详情" }).click();
  await expect
    .element(screen.getByRole("option", { name: "已报价" }))
    .toHaveTextContent("已报价");
  await screen
    .getByLabelText("报价单状态", { exact: true })
    .selectOptions(status);
  await screen.getByRole("button", { name: "保存", exact: true }).click();

  await expect
    .poll(
      async () =>
        (await provider.getOne("romiku_quotes", { id: "q" })).data.status,
    )
    .toBe(status);
});

it("stages edits until Save, restores them on Cancel, and guards leaving with changes", async () => {
  const { screen, provider } = await setup("/quotes/q");
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("tab", { name: "采购方与详情" }).click();
  await screen
    .getByLabelText("采购方名称", { exact: true })
    .fill("Unsaved buyer");
  await screen.getByRole("link", { name: "返回报价单" }).click();
  expect(confirm).toHaveBeenCalled();
  await expect
    .element(screen.getByRole("heading", { name: "Q-001" }))
    .toBeVisible();
  await screen.getByRole("button", { name: "取消", exact: true }).click();
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await expect
    .element(screen.getByLabelText("采购方名称", { exact: true }))
    .toHaveValue("Ana");
  expect(
    (await provider.getOne("romiku_quotes", { id: "q" })).data
      .counterparty_snapshot,
  ).toEqual({ name: "Ana" });
  confirm.mockRestore();
});

it("ignores legacy quote source parameters and keeps the saved item order", async () => {
  const { screen, provider } = await setup(
    "/quotes/new?source=inquiry&sourceId=in",
    {
      inquiryItems: [
        {
          id: "a",
          inquiry_id: "in",
          position: 2,
          sku: "SECOND",
          quantity: 600,
        },
        { id: "z", inquiry_id: "in", position: 1, sku: "FIRST", quantity: 120 },
      ],
    },
  );
  await expect
    .element(screen.getByRole("heading", { name: "新建报价单" }))
    .toBeVisible();
  const selector = document.querySelector<HTMLSelectElement>("form select")!;
  expect(selector.value).toBe("direct");
  expect(Array.from(selector.options, (o) => o.value)).toEqual([
    "direct",
    "outbound",
    "customer",
  ]);
  expect(document.body.textContent).not.toContain("询盘");
  expect(rpc).not.toHaveBeenCalled();
  const items = (await provider.getList("romiku_website_inquiry_items", list))
    .data;
  expect(orderInquiryItems(items).map((row) => row.id)).toEqual(["z", "a"]);
});

it("exports an edited website Quote contact without changing its company or source Inquiry", async () => {
  const { normalizeQuoteExportModel } = await import("./quoteExportModel");
  const { screen, provider } = await setup("/quotes/q", {
    quote: {
      counterparty_snapshot: {
        name: "Ana",
        contact_name: "Ana",
        company: "ABC Nails",
        email: "ana@example.test",
      },
    },
  });
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("tab", { name: "采购方与详情" }).click();
  await screen.getByLabelText("采购方名称", { exact: true }).fill("Bob");
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  await expect
    .poll(
      async () =>
        (await provider.getOne("romiku_quotes", { id: "q" })).data
          .counterparty_snapshot.name,
    )
    .toBe("Bob");
  const saved = (await provider.getOne("romiku_quotes", { id: "q" })).data;
  expect(normalizeQuoteExportModel(saved, []).buyer.company_name).toBe(
    "ABC Nails\nBob",
  );
  expect(saved.counterparty_snapshot).toMatchObject({
    name: "Bob",
    contact_name: "Bob",
    company: "ABC Nails",
    email: "ana@example.test",
  });
  expect(
    (await provider.getOne("romiku_website_inquiries", { id: "in" })).data
      .customer_name,
  ).toBe("Ana");
});

it("shows a clean historical Quote specification without rewriting its saved snapshot", async () => {
  const { screen, provider } = await setup("/quotes/q", {
    items: [
      {
        ...defaultQuoteItems[0],
        product_snapshot: {
          name: "Lamp",
          specification: "Specifications: 48W\n24LEDS",
        },
      },
    ],
  });
  await expect
    .element(screen.getByRole("textbox", { name: "描述与规格" }))
    .toHaveValue("48W\n24LEDS");
  expect(
    (await provider.getOne("romiku_quote_items", { id: "qi" })).data
      .product_snapshot.specification,
  ).toBe("Specifications: 48W\n24LEDS");
});

it("allows spaces while typing a cleaned Quote specification in the edit session", async () => {
  const { screen } = await setup("/quotes/q", {
    items: [
      {
        ...defaultQuoteItems[0],
        product_snapshot: { name: "Lamp", specification: "Specs: 48W" },
      },
    ],
  });
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  const spec = screen.getByRole("textbox", { name: "描述与规格" });
  await spec.fill("48W");
  await spec.click();
  await userEvent.keyboard("{End} 24LEDS");
  await expect.element(spec).toHaveValue("48W 24LEDS");
});

it("retains an independent Quote name through save and reopen with stable number", async () => {
  const { screen, provider } = await setup("/quotes/q");
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen
    .getByLabelText("单据名称", { exact: true })
    .fill("QA-QUOTE-RENAMED");
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  await expect
    .element(
      screen.getByRole("heading", { name: "QA-QUOTE-RENAMED", exact: true }),
    )
    .toBeVisible();
  expect(
    (await provider.getOne("romiku_quotes", { id: "q" })).data,
  ).toMatchObject({
    id: "q",
    document_name: "QA-QUOTE-RENAMED",
    source_website_inquiry_id: "in",
  });
  await screen.rerender(
    <MemoryRouter key="fresh-reopen" initialEntries={["/quotes/q"]}>
      <CoreAdminContext dataProvider={provider}>
        <Routes>{romikuRoutes}</Routes>
      </CoreAdminContext>
    </MemoryRouter>,
  );
  await expect
    .element(
      screen.getByRole("heading", { name: "QA-QUOTE-RENAMED", exact: true }),
    )
    .toBeVisible();
  let filename = "";
  const missingPhoto = vi.spyOn(window, "confirm").mockReturnValue(true);
  const click = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(function (this: HTMLAnchorElement) {
      filename = this.download;
    });
  try {
    await screen
      .getByRole("button", { name: "导出 XLSX", exact: true })
      .click();
    await expect.poll(() => filename).toBe("QA-QUOTE-RENAMED.xlsx");
  } finally {
    click.mockRestore();
    missingPhoto.mockRestore();
  }
});

it("tracks name-only drafts and clears them on cancel without touching brand", async () => {
  const { screen, provider } = await setup("/quotes/q", {
    quote: {
      document_name: "Old",
      counterparty_snapshot: { name: "Buyer", brand: "KEEP" },
    },
  });
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  expect(hasAppDraft()).toBe(false);
  await screen.getByLabelText("单据名称", { exact: true }).fill("New name");
  await expect.poll(() => hasAppDraft()).toBe(true);
  await screen.getByRole("button", { name: "取消", exact: true }).click();
  await expect.poll(() => hasAppDraft()).toBe(false);
  expect(
    (await provider.getOne("romiku_quotes", { id: "q" })).data,
  ).toMatchObject({
    document_name: "Old",
    document_number: "Q-001",
    counterparty_snapshot: { brand: "KEEP" },
  });
});

beforeEach(() => sessionStorage.clear());

function pasteCodes(target: Element, skus: string) {
  const clipboard = new DataTransfer();
  clipboard.setData("text/plain", skus);
  target.dispatchEvent(
    new ClipboardEvent("paste", { clipboardData: clipboard, bubbles: true }),
  );
}
it("queues paste batches without overwriting a newer price or packing edit", async () => {
  let release!: () => void;
  const pause = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.stubGlobal("fetch", async () => {
    await pause;
    return Response.json({ result: [] });
  });
  const { screen, provider } = await setup("/quotes/q", {
    items: [{ ...defaultQuoteItems[0], position: 1 }],
  });
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  const box = screen.getByLabelText("搜索 SKU 或产品").last();
  pasteCodes(box.element(), "B\nC");
  pasteCodes(box.element(), "D\nE");
  const save = screen.getByRole("button", { name: "保存", exact: true });
  await expect.element(save).toBeDisabled();
  await screen.getByLabelText("Qty/Ctn").first().fill("26");
  await screen.getByLabelText("单价", { exact: true }).first().fill("91.45");
  release();
  await expect.element(save).toBeEnabled();
  await save.click();
  await expect
    .poll(async () =>
      (await provider.getList("romiku_quote_items", list)).data
        .sort((a, b) => Number(a.position) - Number(b.position))
        .map((x) => x.sku),
    )
    .toEqual(["A", "B", "C", "D", "E"]);
  const original = (await provider.getOne("romiku_quote_items", { id: "qi" }))
    .data;
  expect(Number(original.unit_price)).toBe(91.45);
  expect(Number(original.packing_snapshot.qty_per_carton)).toBe(26);
});
it("lets a failed batch retry without inserting incomplete or duplicate lines", async () => {
  let failed = true;
  vi.stubGlobal("fetch", async () =>
    failed
      ? new Response(null, { status: 503 })
      : Response.json({ result: [] }),
  );
  const { screen } = await setup("/quotes/q", { items: [] });
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  pasteCodes(
    screen.getByLabelText("搜索 SKU 或产品").first().element(),
    "B\nC",
  );
  const retry = screen.getByRole("button", { name: "重试本批" });
  await expect.element(retry).toBeVisible();
  expect(
    screen.getByLabelText("单价", { exact: true }).elements(),
  ).toHaveLength(0);
  failed = false;
  await retry.click();
  await expect.element(screen.getByText(/已添加 2 行/)).toBeVisible();
  expect(
    screen.getByLabelText("单价", { exact: true }).elements(),
  ).toHaveLength(2);
});
