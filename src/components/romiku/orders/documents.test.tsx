import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { CoreAdminContext } from "ra-core";
import rawFakeRestDataProvider from "ra-data-fakerest";
import { withAtomicDocuments } from "../commercial/tests/withAtomicDocuments";
const fakeRestDataProvider = (
  ...args: Parameters<typeof rawFakeRestDataProvider>
) => withAtomicDocuments(rawFakeRestDataProvider(...args));
import { MemoryRouter, Routes } from "react-router";
import { page } from "vitest/browser";
import { userEvent } from "vitest/browser";
import { romikuRoutes } from "../routes/RomikuRoutes";
import "@/index.css";
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/components/atomic-crm/providers/supabase/supabase", () => ({
  getSupabaseClient: () => ({ rpc }),
}));
const list = {
  pagination: { page: 1, perPage: 100 },
  sort: { field: "id", order: "ASC" as const },
  filter: {},
};
afterEach(() => vi.unstubAllGlobals());
async function setup(
  path: string,
  options?: { orderCustomerCodeVisible?: boolean; status?: string },
) {
  await page.viewport(1440, 1200);
  const header = {
    status: options?.status ?? "draft",
    currency: "USD",
    deposit_percent: 30,
    counterparty_snapshot: { name: "Original buyer" },
    bank_snapshot: { details: "Original bank" },
    terms_snapshot: { payment_terms: "Original terms" },
    freight: 0,
    discount: 0,
    other_expenses: 0,
  };
  const item = {
    sku: "A",
    quantity: 100,
    unit_price: 10,
    product_snapshot: { name: "Original product" },
    packing_snapshot: {},
  };
  const provider = fakeRestDataProvider({
    romiku_quotes: [{ id: "q", document_number: "Q-001", ...header }],
    romiku_quote_items: [{ id: "qi", quote_id: "q", ...item }],
    romiku_pis: [
      { id: "p", document_number: "PI-001", source_quote_id: "q", ...header },
    ],
    romiku_pi_items: [
      { id: "pii", pi_id: "p", source_quote_item_id: "qi", ...item },
    ],
    romiku_orders: [
      {
        id: "o",
        document_number: "SO-001",
        source_pi_id: "p",
        ...header,
        ...(options?.orderCustomerCodeVisible === undefined
          ? {}
          : {
              terms_snapshot: {
                order_export: {
                  customer_code_visible: options.orderCustomerCodeVisible,
                },
              },
            }),
      },
    ],
    romiku_production_orders: [],
    romiku_order_items: [
      { id: "oi", order_id: "o", source_pi_item_id: "pii", ...item },
    ],
    romiku_pi_totals: [],
    romiku_order_totals: [
      {
        id: "o",
        document_number: "SO-001",
        ...header,
        total: 1000,
        remaining_amount: 650,
      },
    ],
    romiku_payments: [],
    romiku_formal_customers: [],
    romiku_formal_customer_directory: [],
    sales: [],
  });
  rpc.mockReset().mockImplementation((_name, args) =>
    Promise.resolve({
      data: args.target_kind === "pi" ? "p" : "o",
      error: null,
    }),
  );
  provider.documentCreateFromSource = async (request: {
    sourceKind: string;
    sourceId: string;
    targetKind: "quote" | "pi" | "order";
  }) => {
    const response = await rpc("romiku_convert_document", {
      source_kind: request.sourceKind,
      source_id: request.sourceId,
      target_kind: request.targetKind,
    });
    return provider.documentSnapshot({
      kind: request.targetKind,
      documentId: response.data,
    });
  };
  const snapshots = vi.spyOn(provider, "documentSnapshot");
  const screen = await render(
    <MemoryRouter initialEntries={[path]}>
      <CoreAdminContext dataProvider={provider}>
        <Routes>{romikuRoutes}</Routes>
      </CoreAdminContext>
    </MemoryRouter>,
  );
  return { screen, provider, snapshots };
}
it("shows the database receivable in the Orders list and opens its detail", async () => {
  const { screen } = await setup("/orders");
  await expect
    .element(screen.getByRole("cell", { name: "USD 650.00", exact: true }))
    .toBeVisible();
  await screen.getByRole("link", { name: "SO-001", exact: true }).click();
  await expect
    .element(screen.getByRole("heading", { name: "SO-001", exact: true }))
    .toBeVisible();
});
it("writes the selected SUN5 Quote machine specification into the item snapshot textarea", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string) => {
      if (input.startsWith("/api/product-catalog"))
        return Promise.resolve(
          new Response(
            JSON.stringify({
              result: [
                {
                  _id: "product-sun5",
                  sku: "SUN5",
                  isPublished: true,
                  name: { en: "Nail Lamp" },
                  category: {
                    slug: { current: "nail-lamps-plug-in" },
                    parent: {
                      slug: { current: "nail-lamps" },
                      parent: { slug: { current: "nail-machines" } },
                    },
                  },
                  parameters: [
                    {
                      label: { en: "Specifications" },
                      value: { en: "48W 24LEDS" },
                    },
                  ],
                  powerSupply: null,
                },
              ],
            }),
          ),
        );
      return Promise.resolve(
        new Response(
          JSON.stringify({
            images: {},
            powerSupplies: { SUN5: { en: "Plug-in" } },
          }),
        ),
      );
    }),
  );
  const { screen } = await setup("/quotes/q");
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen
    .getByLabelText("产品语言 / Product Language")
    .selectOptions("en");
  await screen
    .getByRole("button", { name: "仅用于新产品", exact: true })
    .click();
  const sku = screen
    .getByLabelText("搜索 SKU 或产品", { exact: true })
    .all()[0];
  await sku.fill("SUN");
  await userEvent.keyboard("{Enter}");
  await expect.element(screen.getByText("SUN5", { exact: true })).toBeVisible();
  await screen.getByText("SUN5", { exact: true }).click();
  await expect
    .element(screen.getByLabelText("描述与规格", { exact: true }))
    .toHaveValue("48W 24LEDS Plug-in");
});
it.each([
  ["/quotes/q", "PI", "PI-001"],
  ["/quotes/q", "订单", "SO-001"],
  ["/pi/p", "订单", "SO-001"],
])(
  "confirms conversion from %s to %s before server copy",
  async (path, target, heading) => {
    const { screen } = await setup(path);
    await screen
      .getByRole("button", { name: `创建${target}`, exact: true })
      .click();
    expect(rpc).not.toHaveBeenCalled();
    await expect.element(screen.getByRole("dialog")).toBeVisible();
    await screen.getByRole("button", { name: "取消", exact: true }).click();
    expect(rpc).not.toHaveBeenCalled();
    await screen
      .getByRole("button", { name: `创建${target}`, exact: true })
      .click();
    await screen.getByRole("button", { name: `确认并创建${target}` }).click();
    await expect
      .element(screen.getByRole("heading", { name: heading, exact: true }))
      .toBeVisible();
    expect(rpc).toHaveBeenCalledWith("romiku_convert_document", {
      source_kind: path.startsWith("/pi") ? "pi" : "quote",
      source_id: path.startsWith("/pi") ? "p" : "q",
      target_kind: target === "PI" ? "pi" : "order",
    });
  },
);

it("shows PI XLSX export only for a saved PI and disables it while editing", async () => {
  const { screen } = await setup("/pi/p");
  await expect
    .element(screen.getByRole("button", { name: "导出 XLSX", exact: true }))
    .toBeEnabled();
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await expect
    .element(screen.getByRole("button", { name: "导出 XLSX", exact: true }))
    .toBeDisabled();
});

it.each(["XLSX", "PDF"])(
  "warns which Order rows have no customer code before exporting %s",
  async (format) => {
    const { screen } = await setup("/orders/o", {
      orderCustomerCodeVisible: true,
    });
    await screen
      .getByRole("button", { name: "导出 " + format, exact: true })
      .click();
    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("第 1 行缺少客户货号");
    await expect
      .element(screen.getByRole("button", { name: "仍要导出（留空）" }))
      .toBeVisible();
  },
);
it.each([
  ["pi", "PI"],
  ["orders", "订单"],
])("creates direct %s and saves its own item", async (path, label) => {
  const { screen, provider } = await setup(`/${path}`);
  await screen.getByRole("link", { name: `新建${label}`, exact: true }).click();
  await screen
    .getByLabelText("采购方名称", { exact: true })
    .fill("Direct buyer");
  await screen
    .getByRole("button", { name: `创建${label}`, exact: true })
    .click();
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByRole("button", { name: "新增产品行" }).click();
  await screen.getByLabelText("搜索 SKU 或产品").last().fill("DIRECT");
  await screen.getByText("汇总", { exact: true }).click();
  const numbers = screen.getByRole("spinbutton");
  // Order and PI pages both show their line items first.
  const first = 2;
  await numbers.nth(first).fill("10");
  await numbers.nth(first + 1).fill("3.50");
  await screen.getByText("汇总", { exact: true }).click();
  await expect
    .element(screen.getByText("合计：USD 35.00", { exact: true }))
    .toBeVisible();
  expect(
    (await provider.getList("romiku_formal_customers", list)).data,
  ).toEqual([]);
});

it.each([
  ["pi", "romiku_pi_items"],
  ["orders", "romiku_order_items"],
])(
  "keeps a new %s price blank through save and preserves typed decimals",
  async (path, resource) => {
    const { screen, provider } = await setup(
      `/${path}/${path === "pi" ? "p" : "o"}`,
    );
    await screen.getByRole("button", { name: "编辑", exact: true }).click();
    await screen.getByRole("button", { name: "新增产品行" }).click();
    await screen.getByLabelText("搜索 SKU 或产品").last().fill("NEW-ITEM");
    await screen.getByText("汇总", { exact: true }).click();
    const prices = screen.getByLabelText("单价", { exact: true }).all();
    expect((prices.at(-1)!.element() as HTMLInputElement).value).toBe("");
    await screen.getByRole("button", { name: "保存", exact: true }).click();
    expect(
      (await provider.getList(resource, list)).data.find(
        (row) => row.sku === "NEW-ITEM",
      ),
    ).toMatchObject({
      unit_price: 0,
      unit_price_entered: false,
    });
    await screen.getByRole("button", { name: "编辑", exact: true }).click();
    expect(
      (
        screen
          .getByLabelText("单价", { exact: true })
          .last()
          .element() as HTMLInputElement
      ).value,
    ).toBe("");
    const enteredPrice = screen.getByLabelText("单价", { exact: true }).last();
    await enteredPrice.fill("5.50");
    expect((enteredPrice.element() as HTMLInputElement).value).toBe("5.50");
    await screen.getByRole("button", { name: "保存", exact: true }).click();
    const rows = (await provider.getList(resource, list)).data;
    expect(rows.find((row) => row.sku === "NEW-ITEM")).toMatchObject({
      unit_price: 5.5,
      unit_price_entered: true,
    });
    await screen.getByRole("button", { name: "编辑", exact: true }).click();
    await expect
      .element(screen.getByLabelText("单价", { exact: true }).last())
      .toHaveValue(5.5);
  },
);

it.each(["pi", "orders"])(
  "drops an unsaved %s price draft when editing is cancelled",
  async (path) => {
    const { screen } = await setup(`/${path}/${path === "pi" ? "p" : "o"}`);
    await screen.getByRole("button", { name: "编辑", exact: true }).click();
    await screen.getByLabelText("单价", { exact: true }).fill("5.50");
    await screen.getByRole("button", { name: "取消", exact: true }).click();
    await screen.getByRole("button", { name: "编辑", exact: true }).click();
    await expect
      .element(screen.getByLabelText("单价", { exact: true }))
      .toHaveValue(10);
  },
);

it.each([
  ["pi", "PI"],
  ["orders", "订单"],
])(
  "keeps direct %s first and second product entries in their own rows",
  async (path, label) => {
    const { screen } = await setup(`/${path}`);
    await screen
      .getByRole("link", { name: `新建${label}`, exact: true })
      .click();
    await screen
      .getByLabelText("采购方名称", { exact: true })
      .fill("Direct buyer");
    await screen
      .getByRole("button", { name: `创建${label}`, exact: true })
      .click();
    await screen.getByRole("button", { name: "编辑", exact: true }).click();
    const rows = () => [
      ...document.querySelectorAll<HTMLTableRowElement>("table tbody tr"),
    ];
    const sku = (index: number) =>
      rows()[index].querySelector<HTMLInputElement>(
        'input[aria-label="搜索 SKU 或产品"]',
      )?.value;
    expect(rows()).toHaveLength(1);
    await screen.getByLabelText("搜索 SKU 或产品").first().fill("SUN002");
    await screen.getByText("汇总", { exact: true }).click();
    expect(sku(0)).toBe("SUN002");
    await screen.getByRole("button", { name: "新增产品行" }).click();
    await screen.getByLabelText("搜索 SKU 或产品").last().fill("G02");
    await screen.getByText("汇总", { exact: true }).click();
    expect([sku(0), sku(1)]).toEqual(["SUN002", "G02"]);
    await screen.getByRole("button", { name: "新增产品行" }).click();
    expect([sku(0), sku(1), sku(2)]).toEqual(["SUN002", "G02", ""]);
  },
);

it.each(["/pi/p", "/orders/o"])(
  "focuses the existing %s trailing blank when adding a row",
  async (path) => {
    const { screen } = await setup(path);
    await screen.getByRole("button", { name: "编辑", exact: true }).click();
    const rows = () => [...document.querySelectorAll("table tbody tr")];
    expect(rows()).toHaveLength(2);
    await screen.getByRole("button", { name: "新增产品行" }).click();
    expect(rows()).toHaveLength(2);
    expect(
      rows()[1].querySelector('input[aria-label="搜索 SKU 或产品"]'),
    ).not.toBeNull();
    expect(document.activeElement).toBe(rows()[1].querySelector("input"));
  },
);
it("keeps an Order customer code when its column is hidden, saved and reopened", async () => {
  const { screen, provider } = await setup("/orders/o");
  const checkbox = screen.getByRole("checkbox", { name: "显示客户货号" });
  await expect.element(checkbox).not.toBeChecked();
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await checkbox.click();
  await screen.getByRole("textbox", { name: "客户货号 A" }).fill("BUYER-001");
  await checkbox.click();
  await expect
    .element(screen.getByRole("textbox", { name: "客户货号 A" }))
    .not.toBeInTheDocument();
  await checkbox.click();
  await expect
    .element(screen.getByRole("textbox", { name: "客户货号 A" }))
    .toHaveValue("BUYER-001");
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  await expect
    .poll(
      async () =>
        (await provider.getOne("romiku_order_items", { id: "oi" })).data
          .customer_code,
    )
    .toBe("BUYER-001");
  await expect
    .poll(
      async () =>
        (
          (await provider.getOne("romiku_orders", { id: "o" })).data
            .terms_snapshot as {
            order_export?: { customer_code_visible?: boolean };
          }
        ).order_export?.customer_code_visible,
    )
    .toBe(true);
  await screen.getByRole("link", { name: "返回订单" }).click();
  await screen.getByRole("link", { name: "SO-001", exact: true }).click();
  await expect
    .element(screen.getByRole("checkbox", { name: "显示客户货号" }))
    .toBeChecked();
  await expect
    .element(screen.getByRole("textbox", { name: "客户货号 A" }))
    .toHaveValue("BUYER-001");
});
it.each([
  ["pi", "PI", "romiku_pi_items", "pii"],
  ["orders", "订单", "romiku_order_items", "oi"],
])(
  "edits %s snapshots independently of Quote and PI sources",
  async (path, label, resource, itemId) => {
    const { screen, provider } = await setup(
      `/${path}/${path === "pi" ? "p" : "o"}`,
    );
    const quoteBefore = (await provider.getOne("romiku_quotes", { id: "q" }))
      .data;
    const piBefore = (await provider.getOne("romiku_pis", { id: "p" })).data;
    const sourceItem = (
      await provider.getOne(
        path === "pi" ? "romiku_quote_items" : "romiku_pi_items",
        { id: path === "pi" ? "qi" : "pii" },
      )
    ).data;
    await screen.getByRole("button", { name: "编辑", exact: true }).click();
    await screen.getByRole("spinbutton").nth(2).fill("200");
    await screen.getByLabelText("行操作", { exact: true }).click();
    await screen.getByRole("button", { name: "更多详情", exact: true }).click();
    await screen
      .getByLabelText("规格", { exact: true })
      .fill("Own specification");
    await screen.getByRole("button", { name: "保存详情", exact: true }).click();
    await screen.getByRole("tab", { name: "采购方与详情" }).click();
    await screen
      .getByLabelText("采购方名称", { exact: true })
      .fill("Changed buyer");
    await screen.getByRole("button", { name: "保存", exact: true }).click();
    await expect
      .poll(
        async () =>
          (await provider.getOne(resource, { id: itemId })).data.quantity,
      )
      .toBe(200);
    await expect
      .element(screen.getByRole("status"))
      .toHaveTextContent(`${label}已保存。`);
    expect((await provider.getOne("romiku_quotes", { id: "q" })).data).toEqual(
      quoteBefore,
    );
    if (path === "orders")
      expect((await provider.getOne("romiku_pis", { id: "p" })).data).toEqual(
        piBefore,
      );
    expect(
      (
        await provider.getOne(
          path === "pi" ? "romiku_quote_items" : "romiku_pi_items",
          { id: path === "pi" ? "qi" : "pii" },
        )
      ).data,
    ).toEqual(sourceItem);
  },
);
it("records and corrects deposit/balance receipts without changing source documents", async () => {
  const { screen, provider } = await setup("/orders/o");
  const original = (await provider.getOne("romiku_pis", { id: "p" })).data;
  await expect
    .element(screen.getByText("应收定金: USD 300.00", { exact: true }))
    .toBeVisible();
  await screen.getByRole("button", { name: "添加收款" }).click();
  await screen.getByLabelText("收款金额", { exact: true }).fill("100");
  await screen.getByRole("button", { name: "保存收款", exact: true }).click();
  await expect
    .element(screen.getByText("待收款: USD 900.00", { exact: true }))
    .toBeVisible();
  await screen.getByRole("button", { name: "编辑收款" }).click();
  await screen.getByLabelText("收款金额", { exact: true }).fill("300");
  await screen.getByRole("button", { name: "保存收款", exact: true }).click();
  await expect
    .element(screen.getByText("定金待收: USD 0.00", { exact: true }))
    .toBeVisible();
  await screen.getByRole("button", { name: "添加收款" }).click();
  await screen
    .getByLabelText("收款类型", { exact: true })
    .selectOptions("balance");
  await screen.getByLabelText("收款金额", { exact: true }).fill("700");
  await screen.getByRole("button", { name: "保存收款", exact: true }).click();
  await expect
    .element(screen.getByText("待收款: USD 0.00", { exact: true }))
    .toBeVisible();
  expect((await provider.getOne("romiku_pis", { id: "p" })).data).toEqual(
    original,
  );
  expect(
    (await provider.getList("romiku_formal_customers", list)).data,
  ).toEqual([]);
});

it("does not allow receipts against an unsaved Order edit session", async () => {
  const { screen } = await setup("/orders/o");
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await expect
    .element(screen.getByText("应收定金: USD 300.00", { exact: true }))
    .toBeVisible();
  await expect
    .element(screen.getByText("待收款: USD 1000.00", { exact: true }))
    .toBeVisible();
  await expect
    .element(screen.getByRole("button", { name: "添加收款" }))
    .not.toBeInTheDocument();
});

it.each(["pi", "order"] as const)(
  "%s edited name survives save/reopen without changing number, UUID or lineage",
  async (kind) => {
    const id = kind === "order" ? "o" : "p";
    const resource = kind === "order" ? "romiku_orders" : "romiku_pis";
    const { screen, provider } = await setup(
      `/${kind === "order" ? "orders" : "pi"}/${id}`,
    );
    const original = (await provider.getOne(resource, { id })).data;
    await screen.getByRole("button", { name: "编辑", exact: true }).click();
    await screen
      .getByLabelText("单据名称", { exact: true })
      .fill("QA-RENAMED-20261026");
    await screen.getByRole("button", { name: "保存", exact: true }).click();
    await expect
      .element(
        screen.getByRole("heading", {
          name: "QA-RENAMED-20261026",
          exact: true,
        }),
      )
      .toBeVisible();
    const saved = (await provider.getOne(resource, { id })).data;
    expect(saved.id).toBe(id);
    expect(saved.document_name).toBe("QA-RENAMED-20261026");
    expect(saved.document_number).toBe(original.document_number);
    expect(saved.source_pi_id).toBe(original.source_pi_id);
    expect(saved.source_quote_id).toBe(original.source_quote_id);
    await screen.rerender(
      <MemoryRouter
        key="fresh-reopen"
        initialEntries={[`/${kind === "order" ? "orders" : "pi"}/${id}`]}
      >
        <CoreAdminContext dataProvider={provider}>
          <Routes>{romikuRoutes}</Routes>
        </CoreAdminContext>
      </MemoryRouter>,
    );
    await expect
      .element(
        screen.getByRole("heading", {
          name: "QA-RENAMED-20261026",
          exact: true,
        }),
      )
      .toBeVisible();
    {
      const { default: ExcelJS } = await import("exceljs");
      let exported: Blob | undefined;
      let filename = "";
      const missingPhoto = vi.spyOn(window, "confirm").mockReturnValue(true);
      const create = vi
        .spyOn(URL, "createObjectURL")
        .mockImplementation((blob) => {
          exported = blob as Blob;
          return "blob:local-order-number-test";
        });
      const click = vi
        .spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementation(function (this: HTMLAnchorElement) {
          filename = this.download;
        });
      try {
        await screen
          .getByRole("button", { name: "导出 XLSX", exact: true })
          .click();
        await expect.poll(() => filename).toBe("QA-RENAMED-20261026.xlsx");
        expect(missingPhoto).toHaveBeenCalledWith(
          expect.stringContaining("第 1 行（A）"),
        );
        const book = new ExcelJS.Workbook();
        await book.xlsx.load(await exported!.arrayBuffer());
        expect(book.worksheets[0].getCell("J1").text).toContain(
          String(original.document_number),
        );
        expect(book.worksheets[0].getCell("J1").text).not.toContain(
          "QA-RENAMED-20261026",
        );
        if (kind === "order") {
          await screen
            .getByRole("button", { name: "导出 PDF", exact: true })
            .click();
          await expect
            .poll(() => filename, { timeout: 10000 })
            .toBe("QA-RENAMED-20261026.pdf");
          expect(exported!.type).toBe("application/pdf");
          expect(await exported!.slice(0, 5).text()).toBe("%PDF-");
        }
      } finally {
        missingPhoto.mockRestore();
        create.mockRestore();
        click.mockRestore();
      }
    }
  },
);

it("filters awaiting-payment orders and retains their actual receivable", async () => {
  const { screen } = await setup("/orders", { status: "awaiting_payment" });
  await screen
    .getByRole("combobox", { name: "状态", exact: true })
    .selectOptions("awaiting_payment");
  await expect
    .element(screen.getByRole("link", { name: "SO-001", exact: true }))
    .toBeVisible();
  await expect
    .element(screen.getByRole("cell", { name: "USD 650.00", exact: true }))
    .toBeVisible();
  await screen
    .getByRole("combobox", { name: "状态", exact: true })
    .selectOptions("shipped");
  await expect
    .element(screen.getByRole("link", { name: "SO-001", exact: true }))
    .not.toBeInTheDocument();
  await screen
    .getByRole("combobox", { name: "状态", exact: true })
    .selectOptions("");
  await expect
    .element(screen.getByRole("link", { name: "SO-001", exact: true }))
    .toBeVisible();
});

// A timeout can happen after the server has committed the mutation.
it.each([
  ["quotes", "q", "romiku_quote_items"],
  ["pi", "p", "romiku_pi_items"],
  ["orders", "o", "romiku_order_items"],
])(
  "recovers a committed %s save response without duplicating its new row",
  async (path, id, resource) => {
    const { screen, provider } = await setup(
      `/${path}/${id}`,
      path === "quotes" ? { status: "pending_quote" } : undefined,
    );
    const save = provider.documentSave.bind(provider);
    const saveSpy = vi
      .spyOn(provider, "documentSave")
      .mockImplementation(async (request) => {
        await save(request);
        throw new TypeError("response lost after commit");
      });
    await screen.getByRole("button", { name: "编辑", exact: true }).click();
    await screen
      .getByLabelText("单据名称", { exact: true })
      .fill("Header already written");
    if (path === "quotes")
      await screen.getByRole("tab", { name: "产品项", exact: true }).click();
    await screen.getByRole("button", { name: "新增产品行" }).click();
    await screen.getByLabelText("搜索 SKU 或产品").last().fill("LOST-RESPONSE");
    if (path === "quotes")
      await screen.getByRole("tab", { name: "产品项", exact: true }).click();
    else await userEvent.tab();
    await screen.getByRole("button", { name: "保存", exact: true }).click();
    await expect.element(screen.getByText(/已保存。/)).toBeVisible();
    expect(
      (await provider.getList(resource, list)).data.filter(
        (row) => row.sku === "LOST-RESPONSE",
      ),
    ).toHaveLength(1);
    expect(
      (
        await provider.getOne(
          path === "quotes"
            ? "romiku_quotes"
            : path === "pi"
              ? "romiku_pis"
              : "romiku_orders",
          { id },
        )
      ).data.document_name,
    ).toBe("Header already written");
    expect(saveSpy).toHaveBeenCalledTimes(1);
    await expect
      .element(screen.getByRole("button", { name: "编辑", exact: true }))
      .toBeEnabled();
  },
);

beforeEach(() => sessionStorage.clear());

it.each([
  ["quotes", "q", "romiku_quotes"],
  ["pi", "p", "romiku_pis"],
  ["orders", "o", "romiku_orders"],
])(
  "keeps a newer %s draft when result lookup confirms an earlier save",
  async (path, id, resource) => {
    const { screen, provider } = await setup(
      `/${path}/${id}`,
      path === "quotes" ? { status: "pending_quote" } : undefined,
    );
    const save = provider.documentSave.bind(provider);
    vi.spyOn(provider, "documentSave").mockImplementationOnce(
      async (request) => {
        await save(request);
        throw new TypeError("lost response");
      },
    );
    vi.spyOn(provider, "documentSaveResult").mockResolvedValueOnce(null);
    await screen.getByRole("button", { name: "编辑", exact: true }).click();
    await screen
      .getByLabelText("单据名称", { exact: true })
      .fill("Submitted A");
    await screen.getByRole("button", { name: "保存", exact: true }).click();
    await expect.element(screen.getByText(/保存结果尚未确认/)).toBeVisible();
    await screen
      .getByLabelText("单据名称", { exact: true })
      .fill("Keep draft B");
    await screen
      .getByRole("button", { name: "查询保存结果", exact: true })
      .click();
    await expect
      .element(screen.getByText(/当前修改尚未保存，已保留/))
      .toBeVisible();
    await expect
      .element(screen.getByLabelText("单据名称", { exact: true }))
      .toHaveValue("Keep draft B");
    await expect
      .element(screen.getByRole("button", { name: "保存", exact: true }))
      .toBeDisabled();
    expect((await provider.getOne(resource, { id })).data.document_name).toBe(
      "Submitted A",
    );
    await screen
      .getByRole("button", {
        name: "放弃当前修改并加载已保存版本",
        exact: true,
      })
      .click();
    await expect
      .element(screen.getByRole("button", { name: "编辑", exact: true }))
      .toBeEnabled();
    await screen.getByRole("button", { name: "编辑", exact: true }).click();
    await expect
      .element(screen.getByLabelText("单据名称", { exact: true }))
      .toHaveValue("Submitted A");
  },
);

it.each([
  ["quotes", "报价单"],
  ["pi", "PI"],
  ["orders", "订单"],
])(
  "keeps changed buyer input when %s create result is recovered",
  async (path, label) => {
    const { screen, provider } = await setup(`/${path}/new`);
    const save = provider.documentSave.bind(provider);
    vi.spyOn(provider, "documentSave").mockImplementationOnce(
      async (request) => {
        await save(request);
        throw new TypeError("lost response");
      },
    );
    vi.spyOn(provider, "documentSaveResult").mockResolvedValueOnce(null);
    await screen.getByLabelText("采购方名称", { exact: true }).fill("Buyer A");
    await screen
      .getByRole("button", { name: `创建${label}`, exact: true })
      .click();
    await expect.element(screen.getByText(/保存结果尚未确认/)).toBeVisible();
    await screen.getByLabelText("采购方名称", { exact: true }).fill("Buyer B");
    await screen
      .getByRole("button", { name: "查询创建结果", exact: true })
      .click();
    await expect.element(screen.getByText(/当前输入已保留/)).toBeVisible();
    await expect
      .element(screen.getByLabelText("采购方名称", { exact: true }))
      .toHaveValue("Buyer B");
    await expect
      .element(
        screen.getByRole("link", { name: "查看原请求创建的单据", exact: true }),
      )
      .toBeVisible();
    await expect
      .element(
        screen.getByRole("button", { name: `创建${label}`, exact: true }),
      )
      .toBeDisabled();
  },
);

it.each(["/orders/o", "/pi/p", "/quotes/q"])(
  "reads the line snapshot once per open on %s",
  async (path) => {
    const { screen, snapshots } = await setup(path);
    await expect
      .element(screen.getByRole("button", { name: "编辑", exact: true }))
      .toBeEnabled();
    expect(snapshots).toHaveBeenCalledTimes(1);
  },
);

it("reports a confirmed order save without waiting for payment history", async () => {
  const { screen, provider } = await setup("/orders/o");
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByLabelText("单价", { exact: true }).fill("29");
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const read = provider.getList.bind(provider);
  provider.getList = async (resource, params) => {
    if (resource === "romiku_payments") await pending;
    return read(resource, params);
  };
  try {
    await screen.getByRole("button", { name: "保存", exact: true }).click();
    await expect
      .element(screen.getByText("订单已保存。", { exact: true }), {
        timeout: 1200,
      })
      .toBeVisible();
    expect(
      (await provider.getOne("romiku_order_items", { id: "oi" })).data
        .unit_price,
    ).toBe(29);
  } finally {
    finish();
  }
});

it("returns to the filtered list after viewing an order", async () => {
  const { screen } = await setup("/orders?archived=1");
  await screen.getByRole("link", { name: "SO-001", exact: true }).click();
  await screen
    .getByRole("link", { name: /返回订单/ })
    .first()
    .click();
  await expect
    .element(screen.getByRole("link", { name: "SO-001", exact: true }))
    .toBeVisible();
  expect(
    document.querySelector(".ds-list-toolbar input[type=checkbox]"),
  ).toHaveProperty("checked", true);
});
