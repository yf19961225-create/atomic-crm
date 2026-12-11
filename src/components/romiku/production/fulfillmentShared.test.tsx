import { expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { CoreAdminContext } from "ra-core";
import fakeRestDataProvider from "ra-data-fakerest";
import { useState } from "react";
import { OrderSelect } from "./fulfillmentShared";
import "@/index.css";

const orders = [
  {
    id: "o1",
    document_number: "OD261201001",
    counterparty_snapshot: { name: "Nail Supply" },
  },
  {
    id: "o2",
    document_number: "OD261205002",
    counterparty_snapshot: { name: "Beauty Mart" },
  },
  {
    id: "o3",
    document_number: "OD261210003",
    counterparty_snapshot: { name: "Nail Pro" },
  },
];

function Picker() {
  const [value, setValue] = useState("");
  return (
    <>
      <OrderSelect value={value} onChange={setValue} />
      <output aria-label="已选订单">{value}</output>
    </>
  );
}

const setup = () =>
  render(
    <CoreAdminContext
      dataProvider={fakeRestDataProvider({ romiku_orders: orders })}
    >
      <Picker />
    </CoreAdminContext>,
  );

it("narrows the order list to orders matching the typed customer name", async () => {
  // Arrange
  const screen = await setup();
  const search = screen.getByLabelText("搜索订单");
  await expect.element(search).toBeEnabled();

  // Act
  await search.fill("nail");

  // Assert
  const select = screen.getByRole("combobox", { name: "订单" });
  await expect
    .element(screen.getByRole("option", { name: "找到 2 个订单，请选择" }))
    .toBeInTheDocument();
  expect(
    [...(select.element() as HTMLSelectElement).options].map((o) => o.text),
  ).toEqual([
    "找到 2 个订单，请选择",
    "OD261201001 · Nail Supply",
    "OD261210003 · Nail Pro",
  ]);
  await expect.element(screen.getByLabelText("已选订单")).toHaveTextContent("");
});

it("selects the order when the typed number leaves only one match", async () => {
  // Arrange
  const screen = await setup();
  const search = screen.getByLabelText("搜索订单");
  await expect.element(search).toBeEnabled();

  // Act
  await search.fill("1205");

  // Assert
  await expect
    .element(screen.getByLabelText("已选订单"))
    .toHaveTextContent("o2");
  await expect
    .element(screen.getByRole("combobox", { name: "订单" }))
    .toHaveValue("o2");
});
