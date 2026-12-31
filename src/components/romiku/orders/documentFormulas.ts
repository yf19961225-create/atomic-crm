import type ExcelJS from "exceljs";

// Keep the result alongside the formula for PDF, WPS previews and other readers
// that do not recalculate the workbook when they open it.
export function packedQuantity(
  row: number,
  item: { cartons: number; qtyPerCarton: number | null; quantity: number },
) {
  const { cartons, qtyPerCarton, quantity } = item;
  return cartons > 0 &&
    qtyPerCarton !== null &&
    qtyPerCarton > 0 &&
    Math.abs(cartons * qtyPerCarton - quantity) < 1e-9
    ? { formula: `F${row}*G${row}`, result: quantity }
    : quantity;
}

export function lineTotal(row: number, result: number) {
  return { formula: `ROUND(ROUND(H${row},4)*ROUND(I${row},4),2)`, result };
}

export function commercialTotals(
  sheet: ExcelJS.Worksheet,
  layout: {
    productStart: number;
    summaryStart: number;
    freightRow: number;
    totalAmountRow: number;
    depositRow: number;
    balanceRow: number;
  },
  amounts: {
    totalCtn: number;
    subtotal: number;
    freight: number;
    total: number;
    deposit: number;
    balance: number;
    depositPercent: number;
  },
) {
  const {
    productStart: first,
    summaryStart: sub,
    freightRow: freight,
    totalAmountRow: total,
    depositRow: deposit,
    balanceRow: balance,
  } = layout;
  const last = sub - 1;
  // Neither fixed template has separate rows for discounts or other charges.
  const adjustment =
    (Math.round(amounts.total * 100) -
      Math.round(amounts.subtotal * 100) -
      Math.round(amounts.freight * 100)) /
    100;
  const extra = adjustment ? `${adjustment > 0 ? "+" : ""}${adjustment}` : "";
  sheet.getCell(sub, 6).value = {
    formula: `SUM(F${first}:F${last})`,
    result: amounts.totalCtn,
  };
  sheet.getCell(sub, 10).value = {
    formula: `ROUND(SUM(J${first}:J${last}),2)`,
    result: amounts.subtotal,
  };
  sheet.getCell(freight, 10).value = amounts.freight;
  sheet.getCell(total, 10).value = {
    formula: `ROUND(J${sub}+J${freight}${extra},2)`,
    result: amounts.total,
  };
  sheet.getCell(deposit, 10).value = {
    formula: `ROUND(J${total}*${amounts.depositPercent}%,2)`,
    result: amounts.deposit,
  };
  sheet.getCell(balance, 10).value = {
    formula: `ROUND(J${total}-J${deposit},2)`,
    result: amounts.balance,
  };
}
