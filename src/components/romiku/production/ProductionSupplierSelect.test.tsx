import { expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { CoreAdminContext, type DataProvider } from "ra-core";
import fakeRestDataProvider from "ra-data-fakerest";
import {
  ProductionSupplierSelect,
  suggestedSupplierId,
} from "./ProductionSupplierSelect";
import "@/index.css";

const setup = (productSuppliers: Record<string, unknown>[]) => {
  const base = fakeRestDataProvider({
    romiku_production_orders: [{ id: "po", supplier_id: null }],
    romiku_suppliers: [
      { id: "s1", name: "深圳光源厂", status: "active" },
      { id: "s2", name: "宁波塑料厂", status: "active" },
      { id: "s3", name: "已停用厂", status: "inactive" },
    ],
    romiku_product_suppliers: productSuppliers,
  });
  // The postgrest "sku@in" filter is not understood by raw FakeRest.
  const provider: DataProvider = {
    ...base,
    getList: (resource, params) =>
      base.getList(resource, {
        ...params,
        filter: resource === "romiku_product_suppliers" ? {} : params.filter,
      }),
  };
  return provider;
};

it("saves the supplier picked from the list and shows it as chosen", async () => {
  // Arrange
  const provider = setup([]);
  const screen = await render(
    <CoreAdminContext dataProvider={provider}>
      <ProductionSupplierSelect productionId="po" supplierId={null} />
    </CoreAdminContext>,
  );
  const select = screen.getByRole("combobox", { name: "供应商" });
  await expect.element(select).toBeEnabled();

  // Act
  await select.selectOptions("宁波塑料厂");

  // Assert
  await expect.element(screen.getByText("供应商已保存。")).toBeVisible();
  const { data } = await provider.getOne("romiku_production_orders", {
    id: "po",
  });
  expect(data.supplier_id).toBe("s2");
  expect(data.supplier_snapshot).toEqual({ name: "宁波塑料厂" });
  await expect
    .element(screen.getByRole("option", { name: "已停用厂" }))
    .not.toBeInTheDocument();
});

it("offers the supplier recorded for these SKUs and applies it only on click", async () => {
  // Arrange
  const provider = setup([
    { id: "l1", sku: "QX13", supplier_id: "s1", preferred: true, active: true },
  ]);
  const screen = await render(
    <CoreAdminContext dataProvider={provider}>
      <ProductionSupplierSelect
        productionId="po"
        supplierId={null}
        skus={["QX13"]}
      />
    </CoreAdminContext>,
  );
  const suggestion = screen.getByRole("button", {
    name: "用产品库记录的：深圳光源厂",
  });
  await expect.element(suggestion).toBeVisible();
  expect(
    (await provider.getOne("romiku_production_orders", { id: "po" })).data
      .supplier_id,
  ).toBeNull();

  // Act
  await suggestion.click();

  // Assert
  await expect
    .element(screen.getByRole("combobox", { name: "供应商" }))
    .toHaveValue("s1");
  expect(
    (await provider.getOne("romiku_production_orders", { id: "po" })).data
      .supplier_id,
  ).toBe("s1");
});

it.each([
  [
    "the one preferred supplier",
    [
      ["s1", true],
      ["s2", false],
    ],
    "s1",
  ],
  [
    "the only supplier on record",
    [
      ["s2", false],
      ["s2", false],
    ],
    "s2",
  ],
  [
    "nothing when suppliers disagree",
    [
      ["s1", false],
      ["s2", false],
    ],
    undefined,
  ],
  [
    "nothing when two are preferred",
    [
      ["s1", true],
      ["s2", true],
    ],
    undefined,
  ],
] as const)("suggests %s", (_, links, expected) => {
  expect(
    suggestedSupplierId(
      links.map(([supplier_id, preferred], i) => ({
        id: i,
        supplier_id,
        preferred,
      })),
    ),
  ).toBe(expected);
});
