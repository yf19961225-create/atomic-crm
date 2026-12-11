import { expect, it } from "vitest";
import { duplicateSkuRows } from "./CommercialLineItemsTable";
import { pastedSkus } from "./ProductLibraryLookup";

it("points each repeated SKU at the first row that has it, ignoring case and manual lines", () => {
  const lines = [
    { id: "a", sku: "SS50" },
    { id: "b", sku: "MANUAL" },
    { id: "c", sku: "ss50 " },
    { id: "d", sku: "MANUAL" },
    { id: "e", sku: "QX13" },
  ];
  expect(Object.fromEntries(duplicateSkuRows(lines as never))).toEqual({
    c: 1,
  });
});

it("reads one SKU per spreadsheet row and skips blank rows", () => {
  expect(pastedSkus("SS50\t200\r\n\r\n QX13 \nV8")).toEqual([
    "SS50",
    "QX13",
    "V8",
  ]);
});
