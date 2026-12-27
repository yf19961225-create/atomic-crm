import { beforeAll, afterEach, expect, it, vi } from "vitest";

// These tests exercise the desktop table unless they request a phone viewport.
beforeAll(async () => {
  await page.viewport(1280, 900);
});
import { useState } from "react";
import { render } from "vitest-browser-react";
import { userEvent, page } from "vitest/browser";
import "@/index.css";
import { CoreAdminContext } from "ra-core";
import fakeRestDataProvider from "ra-data-fakerest";
import { CommercialLineItemsTable } from "./CommercialLineItemsTable";
import type {
  CommercialDocumentKind,
  CommercialItem,
} from "./commercialLineItems";

const item = (id: number): CommercialItem => ({
  id: `row-${id}`,
  sku: `SKU-${id}`,
  position: id,
  quantity: 1,
  unit_price: 5.5,
  unit_price_entered: true,
  product_snapshot: {},
  packing_snapshot: {},
});
afterEach(() => vi.restoreAllMocks());
async function setup(kind: CommercialDocumentKind, count = 1) {
  const changes: CommercialItem[][] = [];
  function Fixture() {
    const [items, setItems] = useState(
      Array.from({ length: count }, (_, i) => item(i + 1)),
    );
    return (
      <CoreAdminContext dataProvider={fakeRestDataProvider({})}>
        <CommercialLineItemsTable
          kind={kind}
          documentId="qa"
          items={items}
          currency="USD"
          onChanged={async () => {}}
          onItemsChange={(next) => {
            changes.push(next);
            setItems(next);
          }}
        />
      </CoreAdminContext>
    );
  }
  return { screen: await render(<Fixture />), changes };
}
const inputs = () =>
  Array.from(
    document.querySelectorAll<HTMLInputElement>(
      'input[aria-label="搜索 SKU 或产品"]',
    ),
  );
const enter = (element: Element, init: KeyboardEventInit = {}) =>
  element.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
      ...init,
    }),
  );

it.each(["quote", "pi", "order"] as const)(
  "%s keeps the column headings aligned below the summary only within the table",
  async (kind) => {
    await render(
      <CoreAdminContext dataProvider={fakeRestDataProvider({})}>
        <section className="ds-order-editor">
          <div
            className="ds-document-banner"
            style={{ position: "sticky", top: 0, height: 80 }}
          />
          <CommercialLineItemsTable
            kind={kind}
            documentId="long"
            items={Array.from({ length: 18 }, (_, i) => item(i + 1))}
            currency="USD"
            editable={false}
            onChanged={async () => {}}
          />
          <div style={{ height: "120vh" }} />
        </section>
      </CoreAdminContext>,
    );
    const table = document.querySelector<HTMLTableElement>(
      ".romiku-items-table",
    )!;
    const head = table.tHead!;
    const banner = document.querySelector<HTMLElement>(".ds-document-banner")!;
    const scroller = table.parentElement!;
    table.style.borderSpacing = "0";
    scroller.style.cssText = "width:320px;overflow-x:auto";
    const top = () => Math.round(head.getBoundingClientRect().top);
    window.scrollBy(0, table.getBoundingClientRect().top + 120);
    await expect.poll(top).toBe(80);
    banner.style.height = "110px";
    await expect.poll(top).toBe(110);
    scroller.scrollLeft = 220;
    expect(scroller.scrollLeft).toBeGreaterThan(0);
    const column = Array.from(head.rows[0].cells).findIndex((cell) =>
      cell.textContent?.includes("产品名称"),
    );
    expect(head.rows[0].cells[column].getBoundingClientRect().left).toBeCloseTo(
      table.tBodies[0].rows[0].cells[column].getBoundingClientRect().left,
    );
    banner.style.position = "static";
    window.scrollBy(0, 40);
    await expect.poll(top).toBe(0);
    window.scrollBy(0, table.getBoundingClientRect().bottom + 20);
    await expect
      .poll(() => head.getBoundingClientRect().bottom)
      .toBeLessThanOrEqual(0);
    window.scrollTo(0, 0);
    await expect.poll(top).toBe(Math.round(table.getBoundingClientRect().top));
  },
);

it.each(["quote", "pi", "order"] as const)(
  "%s keeps product identity visible when scrolling to unit prices",
  async (kind) => {
    const { screen, changes } = await setup(kind, 2);
    const table = document.querySelector<HTMLTableElement>(
      ".romiku-items-table",
    )!;
    const scroller = table.parentElement!;
    scroller.parentElement!.classList.add("romiku-ds");
    scroller.style.cssText = "width:680px;max-width:none;overflow-x:auto";
    table.style.borderSpacing = "0";
    if (kind !== "quote") await screen.getByLabelText("显示客户货号").click();
    const head = table.tHead!.rows[0];
    const rows = [head, ...table.tBodies[0].rows];
    const position = (cell: Element) => cell.getBoundingClientRect().left;
    for (const width of [680, 330]) {
      scroller.style.width = width + "px";
      await expect
        .poll(() => scroller.hasAttribute("data-stacked"))
        .toBe(width === 330);
      await expect
        .poll(() => scroller.hasAttribute("data-overflow"))
        .toBe(true);
      scroller.scrollLeft = 0;
      const columns = Array.from(head.cells);
      const price = columns.find((cell) => cell.textContent === "单价")!;
      const last = columns.findIndex((cell) =>
        cell.textContent?.includes("产品名称"),
      );
      const fixed = columns.slice(0, last + 1);
      expect(fixed.map((cell) => cell.textContent).join(" ")).toMatch(
        /(序号|No\.).*货号.*产品名称/,
      );
      const before = fixed.map(position);
      const priceStart = position(price);
      scroller.scrollLeft =
        position(price) - fixed.at(-1)!.getBoundingClientRect().right;
      expect(position(price)).toBeLessThan(priceStart);
      expect(position(price)).toBeGreaterThanOrEqual(
        fixed.at(-1)!.getBoundingClientRect().right - 1,
      );
      expect(price.getBoundingClientRect().right).toBeLessThanOrEqual(
        scroller.getBoundingClientRect().right + 1,
      );
      for (const row of rows) {
        before.forEach((x, i) =>
          expect(Math.abs(position(row.cells[i]) - x)).toBeLessThan(1),
        );
      }
      if (kind !== "quote") {
        const summary = table.tFoot!.rows[0].cells[0];
        expect(position(summary)).toBeCloseTo(before[0]);
        expect(summary.colSpan).toBe(fixed.length);
      }
      expect(inputs()[0].value).toBe("SKU-1");
      expect(
        table.tBodies[0].rows[0].cells[last].querySelector(
          'input[aria-label="产品名称 SKU-1"]',
        ),
      ).toBeTruthy();
    }
    expect(changes).toHaveLength(0);
  },
);

it.each(["quote", "pi", "order"] as const)(
  "%s highlights only the row being edited across frozen and scrolling cells",
  async (kind) => {
    await setup(kind, 2);
    const table = document.querySelector<HTMLTableElement>(
      ".romiku-items-table",
    )!;
    const scroll = table.parentElement!;
    scroll.parentElement!.classList.add("romiku-ds");
    scroll.style.width = "680px";
    await expect.poll(() => scroll.hasAttribute("data-overflow")).toBe(true);
    const [first, second, blank] = table.tBodies[0].rows;
    const colors = (row: HTMLTableRowElement) =>
      Array.from(row.cells, (cell) => getComputedStyle(cell).backgroundColor);
    const price = first.querySelector<HTMLInputElement>(
      'input[aria-label="单价"]',
    )!;
    const quantity = second.querySelector<HTMLInputElement>(
      'input[type="number"][min="0"]',
    )!;
    price.focus();
    scroll.scrollLeft = scroll.scrollWidth;
    await userEvent.hover(first.cells[0]);
    const active = colors(first)[0];
    expect(active).not.toBe(colors(second)[0]);
    expect(colors(first).every((color) => color === active)).toBe(true);
    quantity.focus();
    expect(colors(first)).not.toContain(active);
    expect(colors(second).every((color) => color === active)).toBe(true);
    enter(quantity);
    await expect.poll(() => document.activeElement === inputs()[2]).toBe(true);
    expect(colors(second)).not.toContain(active);
    expect(colors(blank).every((color) => color === active)).toBe(true);
    inputs()[2].blur();
    expect(colors(blank)).not.toContain(active);
  },
);

it.each(["quote", "pi", "order"] as const)(
  "%s final field Enter creates/focuses the next blank without persisting it",
  async (kind) => {
    const { screen, changes } = await setup(kind);
    const last = screen.getByLabelText(kind === "quote" ? "CBM" : "单价", {
      exact: true,
    });
    await last.click();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => document.activeElement === inputs()[1]).toBe(true);
    expect(inputs()).toHaveLength(2);
    expect(changes.flat().every((row) => Boolean(row.sku))).toBe(true);
  },
);

it.each([5, 10, 20])(
  "supports %i sequential entries with one next blank and stable saved prices",
  async (count) => {
    const { screen, changes } = await setup("order");
    await screen.getByRole("button", { name: "手工录入" }).click();
    for (let n = 1; n <= count; n++) {
      const price = screen.getByLabelText("单价", { exact: true }).nth(n - 1);
      await price.click();
      await userEvent.keyboard("{Enter}");
      await expect
        .poll(() => document.activeElement === inputs()[n])
        .toBe(true);
      expect(inputs()).toHaveLength(n + 1);
      if (n < count) {
        await screen
          .getByLabelText("搜索 SKU 或产品", { exact: true })
          .last()
          .fill(`MANUAL-${n + 1}`);
        await userEvent.keyboard("{Enter}");
        await expect
          .poll(
            () => document.querySelectorAll('input[aria-label="单价"]').length,
          )
          .toBe(n + 1);
      }
    }
    expect(changes.at(-1)?.[0].unit_price).toBe(5.5);
    expect(changes.at(-1)?.every((row) => row.sku.trim())).toBe(true);
  },
);

it("focuses the next existing row instead of an earlier blank and ignores repeated/IME Enter", async () => {
  const { screen } = await setup("order", 2);
  await screen.getByRole("button", { name: "新增产品行", exact: true }).click();
  const prices = screen.getByLabelText("单价", { exact: true });
  await prices.nth(0).click();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => document.activeElement === inputs()[1]).toBe(true);
  await prices.nth(1).click();
  const before = inputs().length;
  expect(enter(prices.nth(1).element(), { repeat: true })).toBe(false);
  enter(prices.nth(1).element(), { isComposing: true });
  expect(document.activeElement).toBe(prices.nth(1).element());
  expect(inputs()).toHaveLength(before);
});

// Selecting/committing the initial blank consumes it; this is the regression
// the old advanceRow (which only focused draftSkuRefs[0]) could not handle.
it.each(["quote", "pi", "order"] as const)(
  "%s appends exactly one blank after the last consumed draft",
  async (kind) => {
    const { screen } = await setup(kind);
    await screen.getByLabelText("搜索 SKU 或产品").nth(1).fill("MANUAL-LAST");
    await screen
      .getByLabelText(kind === "quote" ? "CBM" : "单价", { exact: true })
      .nth(0)
      .click();
    await expect
      .poll(() => document.querySelectorAll('input[aria-label="单价"]').length)
      .toBe(2);
    expect(inputs()).toHaveLength(3);
    await screen
      .getByLabelText(kind === "quote" ? "CBM" : "单价", { exact: true })
      .nth(1)
      .click();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => inputs().length).toBe(3);
    await expect.poll(() => document.activeElement === inputs()[2]).toBe(true);
    expect(inputs().filter((input) => input.value === "")).toHaveLength(1);
  },
);

it("recovers order snapshot images in editable and reopened read-only rows without saving any fields", async () => {
  const website = "https://romiku.com/images/products-local/st210_main.jpg";
  vi.spyOn(globalThis, "fetch").mockImplementation(
    async (input) =>
      new Response(
        JSON.stringify(
          String(input).startsWith("/api/product-catalog")
            ? { result: [] }
            : { images: { ST210: website } },
        ),
      ),
  );
  const saved = {
    ...item(1),
    sku: "ST210",
    product_snapshot: { image_url: "https://example.invalid/st210.png" },
  };
  const before = JSON.stringify(saved);
  const onItemsChange = vi.fn();
  const provider = fakeRestDataProvider({});
  const update = vi.spyOn(provider, "update");
  for (const editable of [true, false]) {
    const screen = await render(
      <CoreAdminContext dataProvider={provider}>
        <CommercialLineItemsTable
          kind="order"
          documentId="qa"
          items={[saved]}
          currency="USD"
          editable={editable}
          onChanged={async () => {}}
          onItemsChange={onItemsChange}
        />
      </CoreAdminContext>,
    );
    screen
      .getByRole("img", { name: "ST210 图片" })
      .element()
      .dispatchEvent(new Event("error"));
    await expect
      .element(screen.getByRole("img", { name: "ST210 图片" }))
      .toHaveAttribute("src", website);
    expect(JSON.stringify(saved)).toBe(before);
    expect(onItemsChange).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    await screen.unmount();
  }
});

it.each(["quote", "pi", "order"] as const)(
  "%s empty draft Enter does not create another blank",
  async (kind) => {
    const { screen } = await setup(kind, 0);
    const blank = screen
      .getByLabelText("搜索 SKU 或产品", { exact: true })
      .last();
    const before = inputs().length;
    await blank.click();
    await userEvent.keyboard("{Enter}{Enter}{Enter}");
    expect(inputs()).toHaveLength(before);
  },
);

it("Quote CNY price Enter advances without submitting the form", async () => {
  const submit = vi.fn((event: React.FormEvent) => event.preventDefault());
  const screen = await render(
    <CoreAdminContext dataProvider={fakeRestDataProvider({})}>
      <form onSubmit={submit}>
        <CommercialLineItemsTable
          kind="quote"
          documentId="fx"
          items={[item(1)]}
          currency="USD"
          quoteFxEnabled
          quoteFxRate={7.2}
          onChanged={async () => {}}
          onItemsChange={() => {}}
        />
        <button type="submit">整单保存</button>
      </form>
    </CoreAdminContext>,
  );
  await screen.getByLabelText("人民币单价").click();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => document.activeElement === inputs()[1]).toBe(true);
  expect(submit).not.toHaveBeenCalled();
});

// Every ordinary single-line cell must support the same next-row workflow.
it.each(["quote", "pi", "order"] as const)(
  "%s Enter from name, packing and quantity cells reuses the existing blank SKU",
  async (kind) => {
    await setup(kind);
    const row = inputs()[0].closest("tr")!;
    const fields = Array.from(
      row.querySelectorAll<HTMLInputElement>("input"),
    ).filter(
      (field) => !field.readOnly && !field.disabled && field !== inputs()[0],
    );
    expect(fields.length).toBeGreaterThan(2);
    for (const field of fields) {
      field.focus();
      await userEvent.keyboard("{Enter}");
      await expect
        .poll(() => document.activeElement === inputs()[1])
        .toBe(true);
      expect(inputs()).toHaveLength(2);
    }
  },
);

it("confirmed SKU Enter advances rather than reopening search", async () => {
  const { screen } = await setup("order");
  await screen.getByLabelText("搜索 SKU 或产品").nth(0).click();
  await userEvent.keyboard("{Enter}");
  await expect.poll(() => document.activeElement === inputs()[1]).toBe(true);
  expect(inputs()).toHaveLength(2);
});

it.each(["quote", "pi", "order"] as const)(
  "%s keeps focus and reveals the next blank row during repeated catalog entry",
  async (kind) => {
    let candidate = "TEST-1";
    vi.spyOn(globalThis, "fetch").mockImplementation(
      async (input) =>
        new Response(
          JSON.stringify(
            String(input).startsWith("/api/product-catalog")
              ? {
                  result: [
                    {
                      _id: candidate,
                      sku: candidate,
                      isPublished: true,
                      name: { zh: `Product ${candidate}` },
                    },
                  ],
                }
              : { images: {}, powerSupplies: {} },
          ),
        ),
    );
    const { screen, changes } = await setup(kind, 0);
    const panel = document.querySelector<HTMLElement>(".commercial-lines")!;
    // Keep the same fixed column widths and horizontal scroller as the CRM,
    // including when the image placeholder resolves after the row is added.
    panel.classList.add("romiku-ds");
    panel.style.width = "333px";
    panel.style.maxHeight = "260px";
    panel.style.overflowY = "auto";
    await screen.getByLabelText("搜索 SKU 或产品").click();
    for (let n = 1; n <= 5; n++) {
      candidate = `TEST-${n}`;
      await userEvent.keyboard(candidate);
      await expect
        .element(
          screen.getByRole("button", {
            name: new RegExp(`${candidate} · Product ${candidate}`),
          }),
        )
        .toBeVisible();
      await userEvent.keyboard("{Enter}");
      await expect
        .poll(() => (document.activeElement as HTMLInputElement)?.value)
        .toBe(`Product ${candidate}`);
      // Product selection consumes Enter; a subsequent Enter advances the row.
      expect(inputs()).toHaveLength(n + 1);
      const nextRow = inputs()[n].closest("tr")!;
      expect(nextRow.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        panel.getBoundingClientRect().bottom + 1,
      );
      if (n === 1) expect(panel.scrollTop).toBe(0);
      if (n === 5) expect(panel.scrollTop).toBeGreaterThan(0);
      await userEvent.keyboard("{Enter}");
      await expect
        .poll(() => document.activeElement === inputs()[n])
        .toBe(true);
      expect(inputs()).toHaveLength(n + 1);
      await userEvent.keyboard("{Enter}{Enter}");
      expect(inputs()).toHaveLength(n + 1);
    }
    expect(changes.at(-1)?.map((row) => row.sku)).toEqual([
      "TEST-1",
      "TEST-2",
      "TEST-3",
      "TEST-4",
      "TEST-5",
    ]);
  },
);

it("name IME/repeat and multiline specification Enter do not advance", async () => {
  await setup("order");
  const row = inputs()[0].closest("tr")!;
  const name = row.querySelector<HTMLInputElement>(
    'input[aria-label="产品名称 SKU-1"]',
  )!;
  name.focus();
  enter(name, { isComposing: true });
  enter(name, { keyCode: 229 });
  enter(name, { repeat: true });
  expect(document.activeElement).toBe(name);
  const specification = row.querySelector("textarea")!;
  specification.focus();
  await userEvent.keyboard("line one{Enter}line two");
  expect(specification.value).toBe("line one\nline two");
  expect(document.activeElement).toBe(specification);
  expect(inputs()).toHaveLength(2);
});

it("lets the SKU field finish IME composition before row navigation", async () => {
  await setup("order");
  const sku = inputs()[0];
  sku.focus();
  sku.dispatchEvent(
    new CompositionEvent("compositionstart", { bubbles: true }),
  );
  enter(sku);
  expect(document.activeElement).toBe(sku);
  sku.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
});

it.each(["pi", "order"] as const)(
  "aligns %s summary values with their labeled columns",
  async (kind) => {
    await setup(kind);
    const table = document.querySelector<HTMLTableElement>(
      ".romiku-items-table",
    )!;
    const labels = Array.from(
      table.tHead!.rows[0].cells,
      (cell) => cell.textContent,
    );
    const totals = Array.from(table.tFoot!.rows[0].cells).flatMap((cell) =>
      Array(cell.colSpan).fill(cell.textContent),
    );
    expect(totals).toHaveLength(labels.length);
    expect(totals[labels.indexOf("箱数")]).toBe("0");
    expect(totals[labels.indexOf("总数量")]).toBe("1");
    expect(totals[labels.indexOf(kind === "order" ? "总金额" : "金额")]).toBe(
      "USD 5.50",
    );
  },
);

it.each(["quote", "pi", "order"] as const)(
  "%s keeps both SKU entry modes in the SKU column with empty matching cells",
  async (kind) => {
    const { screen } = await setup(kind);
    const table = document.querySelector<HTMLTableElement>(
      ".romiku-items-table",
    )!;
    const headers = [...table.tHead!.rows[0].cells];
    const skuColumn = headers.findIndex((header) =>
      /货号/.test(header.textContent || ""),
    );
    const row = table.tBodies[0].rows[1];
    for (const manual of [false, true]) {
      if (manual)
        await screen.getByRole("button", { name: "手工录入" }).click();
      expect(row.cells.length).toBe(headers.length);
      expect(row.querySelectorAll("input")).toHaveLength(1);
      expect(row.querySelector("input")?.closest("td")).toBe(
        row.cells[skuColumn],
      );
      expect(
        [...row.cells]
          .slice(skuColumn + 1)
          .every((cell) => cell.childElementCount === 0),
      ).toBe(true);
    }
  },
);

it("preserves typed SKU when switching to manual entry and ignores IME/repeated Enter", async () => {
  const { screen, changes } = await setup("order", 0);
  const blank = screen.getByLabelText("搜索 SKU 或产品");
  await blank.fill("MANUAL-IME");
  await screen.getByRole("button", { name: "手工录入" }).click();
  const input = blank.element() as HTMLInputElement;
  expect(input.value).toBe("MANUAL-IME");
  enter(input, { isComposing: true });
  enter(input, { repeat: true });
  expect(changes).toHaveLength(0);
  await userEvent.keyboard("{Enter}");
  await expect
    .poll(() => changes.at(-1)?.map((row) => row.sku))
    .toEqual(["MANUAL-IME"]);
  await expect.poll(() => document.activeElement).toBe(inputs()[1]);
});

it("commits an unmatched SKU on Enter once the catalog search has finished", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ result: [] })),
  );
  const { screen, changes } = await setup("pi", 0);
  await screen.getByLabelText("搜索 SKU 或产品").fill("UNLISTED");
  await expect.element(screen.getByText("未找到匹配产品")).toBeVisible();
  await userEvent.keyboard("{Enter}");
  await expect
    .poll(() => changes.at(-1)?.map((row) => row.sku))
    .toEqual(["UNLISTED"]);
});

it("quote packing edits preserve the quotation quantity when cartons are not part of its UI", async () => {
  const { screen, changes } = await setup("quote");
  await screen.getByLabelText("Qty/Ctn", { exact: true }).fill("30");
  await expect.poll(() => changes.length).toBeGreaterThan(0);
  expect(changes.at(-1)?.[0].quantity).toBe(1);
  expect(changes.at(-1)?.[0].packing_snapshot).toMatchObject({
    qty_per_carton: "30",
  });
});

it("keeps a valid manually entered quote CBM in the staged snapshot before blur", async () => {
  const { screen, changes } = await setup("quote");
  await screen.getByLabelText("CBM", { exact: true }).fill("0.150");
  await expect
    .poll(
      () =>
        (changes.at(-1)?.[0].packing_snapshot as Record<string, unknown>)
          ?.carton_cbm,
    )
    .toBe(0.15);
});

it.each([
  ["order", undefined],
  ["pi", "110V 5W"],
] as const)(
  "%s line picks up library specifications only outside orders",
  async (kind, expected) => {
    // Arrange
    vi.spyOn(globalThis, "fetch").mockImplementation(
      async (input) =>
        new Response(
          JSON.stringify(
            String(input).startsWith("/api/product-catalog")
              ? {
                  result: [
                    {
                      _id: "lamp",
                      sku: "LAMP-1",
                      isPublished: true,
                      name: { zh: "美甲灯" },
                      parameters: [
                        { label: { zh: "参数" }, value: { zh: "110V 5W" } },
                      ],
                    },
                  ],
                }
              : { images: {}, powerSupplies: {} },
          ),
        ),
    );
    const { screen, changes } = await setup(kind, 0);

    // Act
    await screen.getByLabelText("搜索 SKU 或产品").fill("LAMP-1");
    await userEvent.keyboard("{Enter}");

    // Assert
    await expect
      .poll(() => changes.at(-1)?.[0]?.product_snapshot?.name)
      .toBe("美甲灯");
    expect(changes.at(-1)?.[0]?.product_snapshot?.specification).toBe(expected);
  },
);

it.each(["quote", "pi", "order"] as const)(
  "%s edits another line without overwriting the previous draft",
  async (kind) => {
    const { screen, changes } = await setup(kind, 3);
    const price = screen.getByLabelText("单价", { exact: true });
    await price.nth(1).fill("11.15");
    await price.nth(0).fill("22.25");
    await price.nth(2).fill("33.5");
    expect(changes.at(-1)?.map((row) => Number(row.unit_price))).toEqual([
      22.25, 11.15, 33.5,
    ]);
  },
);

it.each(["quote", "pi", "order"] as const)(
  "%s phone product updates the draft between rows",
  async (kind) => {
    await page.viewport(390, 844);
    try {
      const { screen, changes } = await setup(kind, 2);
      await screen.getByRole("button", { name: "编辑明细 SKU-1" }).click();
      await screen.getByLabelText("单价", { exact: true }).fill("13");
      if (kind !== "quote") {
        await screen.getByLabelText("箱数", { exact: true }).fill("3");
        await screen.getByLabelText("每箱数量", { exact: true }).fill("5");
        await expect
          .element(screen.getByLabelText("总数量", { exact: true }))
          .toHaveValue(15);
        await expect
          .element(screen.getByRole("dialog"))
          .toHaveTextContent("USD 195.00");
      }
      await screen.getByRole("button", { name: "下一项" }).click();
      await expect
        .element(screen.getByLabelText("产品名称 SKU-2"))
        .toBeVisible();
      await screen.getByRole("button", { name: "完成编辑" }).click();
      expect(changes.at(-1)?.[0].unit_price).toBe(13);
    } finally {
      await page.viewport(1280, 900);
    }
  },
);
