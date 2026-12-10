import { expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { CoreAdminContext, type DataProvider } from "ra-core";
import { MemoryRouter } from "react-router";
import {
  QuoteMarginPanel,
  QuoteValidity,
  useQuoteMargins,
} from "./QuoteInsights";
import type { CommercialItem } from "../commercial/commercialLineItems";

const tables: Record<string, Record<string, unknown>[]> = {
  romiku_product_suppliers: [
    { id: "ps1", sku: "RMK-1", preferred: true, active: true },
    { id: "ps2", sku: "RMK-2", preferred: false, active: true },
  ],
  romiku_current_reference_cost: [
    { id: "c1", product_supplier_id: "ps1", cost: 71.2, currency: "CNY" },
    { id: "c2", product_supplier_id: "ps2", cost: 64.08, currency: "CNY" },
  ],
  romiku_quotes: [
    {
      id: "q-old",
      formal_customer_id: "fc",
      currency: "USD",
      document_date: "2026-08-02",
    },
  ],
  romiku_quote_items: [
    { id: "qi", quote_id: "q-old", sku: "RMK-1", unit_price: 18.2 },
  ],
  romiku_order_items: [],
  romiku_orders: [],
};
const inValues = (raw: unknown) =>
  String(raw)
    .slice(1, -1)
    .split(",")
    .map((v) => v.replace(/^"|"$/g, ""));
const provider = {
  getList: vi.fn(
    async (
      resource: string,
      { filter }: { filter: Record<string, unknown> },
    ) => {
      const rows = (tables[resource] ?? []).filter((row) =>
        Object.entries(filter).every(([key, value]) =>
          key.endsWith("@in")
            ? inValues(value).includes(String(row[key.slice(0, -3)]))
            : row[key] === value,
        ),
      );
      return { data: rows, total: rows.length };
    },
  ),
  getMany: vi.fn(async () => ({ data: [] })),
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
} as unknown as DataProvider;

function Harness({ items }: { items: CommercialItem[] }) {
  const margins = useQuoteMargins(
    {
      id: "q-new",
      currency: "USD",
      usd_cny_rate: 7.12,
      formal_customer_id: "fc",
    },
    items,
  );
  return (
    <>
      <output aria-label="整单毛利">{margins.margin?.toFixed(1) ?? "—"}</output>
      <QuoteMarginPanel margins={margins} currency="USD" />
    </>
  );
}

it("shows private cost and margin per line, flags low margins and recalls the customer's last price", async () => {
  // Arrange: costs convert to USD 10.00 and USD 9.00 at the quote's rate.
  const items = [
    {
      id: "a",
      sku: "RMK-1",
      quantity: 100,
      unit_price: 12.5,
      product_snapshot: { name: "锅具套装" },
    },
    {
      id: "b",
      sku: "RMK-2",
      quantity: 100,
      unit_price: 10,
      product_snapshot: {},
    },
  ] as CommercialItem[];

  // Act
  const screen = await render(
    <MemoryRouter>
      <CoreAdminContext dataProvider={provider}>
        <Harness items={items} />
      </CoreAdminContext>
    </MemoryRouter>,
  );

  // Assert
  await expect
    .element(screen.getByText("20.0%", { exact: true }))
    .toBeVisible();
  await expect.element(screen.getByText("10.0%低于底线")).toBeVisible();
  expect(document.querySelectorAll('[data-low-margin="true"]')).toHaveLength(1);
  await expect
    .element(screen.getByText(/上次报给该客户 USD 18\.20（2026-08）/))
    .toBeVisible();
  await expect
    .element(screen.getByLabelText("整单毛利"))
    .toHaveTextContent("15.6");
  expect(provider.create).not.toHaveBeenCalled();
  expect(provider.update).not.toHaveBeenCalled();
});

it("counts down the validity and marks an expired quote", async () => {
  const screen = await render(
    <>
      <span data-testid="left">
        <QuoteValidity
          validUntil="2026-12-12"
          status="quoted"
          today="2026-12-10"
        />
      </span>
      <span data-testid="gone">
        <QuoteValidity
          validUntil="2026-12-01"
          status="quoted"
          today="2026-12-10"
        />
      </span>
    </>,
  );
  await expect
    .element(screen.getByTestId("left"))
    .toHaveTextContent("12-12还剩 2 天");
  await expect.element(screen.getByTestId("gone")).toHaveTextContent("已过期");
});
