import { expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { DocumentHeaderSummary } from "./DocumentHeaderSummary";
import { commands } from "vitest/browser";

it.each(["pi", "order"] as const)(
  "%s summary keeps timestamp dates on the selected local calendar day",
  async (kind) => {
    await commands.setTimezone("Asia/Shanghai");
    const screen = await render(
      <DocumentHeaderSummary
        kind={kind}
        editable={false}
        values={{
          document_date: "2026-10-31",
          due_at: "2026-10-31T16:00:00.000Z",
        }}
        onChange={() => {}}
      />,
    );
    await expect
      .element(screen.getByText("2026-11-01", { exact: true }))
      .toBeVisible();
    await expect
      .element(screen.getByText("2026-10-31", { exact: true }))
      .toBeVisible();
  },
);

it.each([true, false])(
  "omits the payment date from quotes (editable=%s) without clearing stored dates",
  async (editable) => {
    const onChange = vi.fn();
    const values = { due_at: "2026-11-01T00:00:00.000Z" };
    const screen = await render(
      <DocumentHeaderSummary
        kind="quote"
        editable={editable}
        values={values}
        customers={[]}
        onChange={onChange}
      />,
    );
    await expect
      .element(screen.getByText("计划收款日期"))
      .not.toBeInTheDocument();
    await expect
      .element(screen.getByLabelText("计划收款日期"))
      .not.toBeInTheDocument();
    if (editable) {
      await screen.getByLabelText("单据名称", { exact: true }).fill("New");
      expect(onChange).toHaveBeenLastCalledWith({
        ...values,
        document_name: "New",
      });
    }
  },
);

it("shows the saved customer snapshot and edits only the document values", async () => {
  const onChange = vi.fn();
  const screen = await render(
    <DocumentHeaderSummary
      kind="order"
      editable={false}
      values={{
        document_number: "SO-001",
        document_date: "2026-09-20",
        currency: "USD",
        due_at: "2026-10-20",
        expected_delivery_at: "2026-10-30T00:00:00.000Z",
        counterparty_snapshot: {
          name: "Ana",
          brand: "Salon A",
          country: "Spain",
          contact: "Ana Buyer",
          whatsapp: "+34123",
          email: "ana@example.test",
          shipping_address: "Madrid",
        },
      }}
      onChange={onChange}
    />,
  );
  await expect.element(screen.getByText("Salon A")).not.toBeInTheDocument();
  await expect.element(screen.getByText("Madrid")).toBeVisible();
  await screen.rerender(
    <DocumentHeaderSummary
      kind="order"
      editable
      values={{ counterparty_snapshot: { name: "Ana" } }}
      onChange={onChange}
      customers={[]}
    />,
  );
  await screen
    .getByLabelText("客户名称", { exact: true })
    .fill("Document-only name");
  expect(onChange).toHaveBeenLastCalledWith({
    counterparty_snapshot: { name: "Document-only name" },
  });
});

it("hides the legacy document language selector for Quote", async () => {
  const screen = await render(
    <DocumentHeaderSummary
      kind="quote"
      editable
      values={{ document_language: "zh", currency: "USD" }}
      onChange={vi.fn()}
      customers={[]}
    />,
  );
  expect(
    screen.getByLabelText("表格类型 / 单据语言", { exact: true }).all(),
  ).toHaveLength(0);
});

it("copies an existing Formal Customer into only the current document snapshot", async () => {
  const onChange = vi.fn();
  const screen = await render(
    <DocumentHeaderSummary
      kind="quote"
      editable
      values={{ counterparty_snapshot: { name: "Manual buyer" } }}
      customers={[
        {
          id: "customer-1",
          name: "Formal customer",
          country: "Spain",
          email: "formal@example.test",
        },
      ]}
      onChange={onChange}
    />,
  );
  await screen
    .getByLabelText("选择正式客户", { exact: true })
    .selectOptions("customer-1");
  expect(onChange).toHaveBeenLastCalledWith({
    counterparty_snapshot: {
      name: "Formal customer",
      country: "Spain",
      email: "formal@example.test",
    },
    formal_customer_id: "customer-1",
  });
});

it.each(["pi", "order"] as const)(
  "keeps document language stored but hides its selector on %s documents",
  async (kind) => {
    const screen = await render(
      <DocumentHeaderSummary
        kind={kind}
        editable
        values={{ document_language: "es", currency: "USD" }}
        onChange={vi.fn()}
        customers={[]}
      />,
    );
    expect(
      screen.getByLabelText("表格类型 / 单据语言", { exact: true }).all(),
    ).toHaveLength(0);
  },
);

it.each(["quote", "pi", "order"] as const)(
  "%s name is independent of brand and number is readonly",
  async (kind) => {
    const onChange = vi.fn();
    const values = {
      document_number: "LEGACY-001",
      document_name: "October Tú",
      counterparty_snapshot: { brand: "KEEP" },
    };
    const screen = await render(
      <DocumentHeaderSummary
        kind={kind}
        values={values}
        editable
        onChange={onChange}
        customers={[]}
      />,
    );
    await expect
      .element(screen.getByLabelText("单据编号", { exact: true }))
      .toHaveAttribute("readonly");
    await screen
      .getByLabelText("单据名称", { exact: true })
      .fill("Marianne 美甲灯");
    expect(onChange).toHaveBeenLastCalledWith({
      ...values,
      document_name: "Marianne 美甲灯",
    });
    await screen.getByLabelText("单据名称", { exact: true }).fill("");
    expect(onChange).toHaveBeenLastCalledWith({ ...values, document_name: "" });
    await screen.rerender(
      <DocumentHeaderSummary
        kind={kind}
        values={values}
        editable={false}
        onChange={onChange}
      />,
    );
    await expect
      .element(screen.getByText("October Tú", { exact: true }))
      .toBeVisible();
  },
);
