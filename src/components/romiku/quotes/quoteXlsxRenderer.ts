import ExcelJS from "exceljs";
import type { QuoteExportModel } from "./quoteExportModel.js";
import {
  applyStyle,
  writeDocumentHeader,
  quantityNumberFormat,
  captureStyle,
  clearResidualDynamicMerges,
  formatDate,
  moneyFormat,
  preflightDocumentImages,
  preserveTemplatePackage,
  configureDocumentPrint,
  unmerge,
  type PreparedProductImage,
  type RowStyle,
} from "../orders/orderXlsxRenderer.js";

export type QuoteRenderOptions = {
  confirmMissing?: (message: string) => boolean;
  prepareImage?: (
    url: string,
    row: number,
  ) => Promise<PreparedProductImage | undefined>;
  /** Inquiry keeps its fixed ROMIKU supplier block verbatim. */
  preserveTemplateSeller?: boolean;
};

const PRODUCT_START = 9;
const TEMPLATE_PRODUCT_ROWS = 4;

export type QuoteTemplateLayout = {
  productStart: number;
  lastProductRow: number;
};

/** The fixed Quote sheet has no Summary or footer after its product region. */
export function buildQuoteTemplateLayout(
  itemCount: number,
): QuoteTemplateLayout {
  return {
    productStart: PRODUCT_START,
    lastProductRow: PRODUCT_START - 1 + Math.max(0, itemCount),
  };
}

const clearQuoteDynamicMerges = (sheet: ExcelJS.Worksheet) => {
  Object.values(sheet.model.merges)
    .filter((range): range is string => typeof range === "string")
    .filter((range) =>
      (range.match(/\d+/g)?.map(Number) || []).some(
        (row) => row >= PRODUCT_START,
      ),
    )
    .forEach((range) => unmerge(sheet, range));
};

const styleForProductRow = (
  index: number,
  itemCount: number,
  styles: { first: RowStyle; middle: RowStyle; last: RowStyle },
) =>
  index === itemCount - 1
    ? styles.last
    : index === 0
      ? styles.first
      : styles.middle;

/**
 * Renders the fixed RFQ template solely from a normalized saved-snapshot
 * model. Its package finishing path is intentionally shared with Order/PI so
 * the template logo, native drawing package and print setup remain intact.
 */
export async function renderQuoteXlsx(
  model: QuoteExportModel,
  template: ArrayBuffer,
  options: QuoteRenderOptions = {},
): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(template);
  workbook.calcProperties.fullCalcOnLoad = true;
  const sheet = workbook.worksheets[0];
  const columns = model.templateKind === "website" ? 9 : 8;
  const styles = {
    first: captureStyle(sheet, PRODUCT_START, columns),
    middle: captureStyle(sheet, PRODUCT_START + 1, columns),
    last: captureStyle(
      sheet,
      PRODUCT_START + TEMPLATE_PRODUCT_ROWS - 1,
      columns,
    ),
  };
  const layout = buildQuoteTemplateLayout(model.items.length);

  clearQuoteDynamicMerges(sheet);
  sheet.spliceRows(
    PRODUCT_START,
    TEMPLATE_PRODUCT_ROWS,
    ...Array.from({ length: model.items.length }, () => []),
  );
  clearResidualDynamicMerges(
    sheet,
    PRODUCT_START,
    Math.max(PRODUCT_START + TEMPLATE_PRODUCT_ROWS, layout.lastProductRow),
  );
  sheet.name = model.worksheetName;
  if (model.templateKind === "direct") {
    // Only H1 has the top edge in the supplied template. Give each cell its
    // own style so the left edge of merged A1:F1 cannot become a divider.
    const edge = sheet.getCell(1, columns).border?.top ?? {
      style: "thin" as const,
    };
    for (let col = 1; col <= columns; col++) {
      const cell = sheet.getCell(1, col);
      cell.style = {
        ...cell.style,
        border: {
          ...cell.border,
          top: edge,
          ...(col === 1 && { left: edge }),
          ...(col === columns && { right: edge }),
        },
      };
    }
  }
  writeDocumentHeader(
    sheet,
    columns,
    model.document.number,
    formatDate(model.document.date),
  );
  if (!options.preserveTemplateSeller)
    [
      model.seller.company_name,
      model.seller.address,
      model.seller.tel_whatsapp,
      model.seller.website,
      model.seller.email,
    ].forEach((value, index) => {
      sheet.getCell(3 + index, 3).value = value;
    });

  [
    model.buyer.company_name,
    model.buyer.address,
    model.buyer.tel_whatsapp,
    model.buyer.website,
    model.buyer.email,
  ].forEach((value, index) => {
    sheet.getCell(3 + index, 6).value = value || null;
  });

  model.items.forEach((item, index) => {
    const row = layout.productStart + index;
    applyStyle(
      sheet,
      row,
      styleForProductRow(index, model.items.length, styles),
      columns,
    );
    sheet.getCell(row, 1).value = {
      formula: `ROW()-${PRODUCT_START - 1}`,
      result: item.position,
    };
    sheet.getCell(row, 2).value = item.sku;
    sheet.getCell(row, 3).value = item.name;
    sheet.getCell(row, 5).value = item.specification;
    if (columns === 9) sheet.getCell(row, 6).value = item.requestedQuantity;
    sheet.getCell(row, columns - 2).value = item.qtyPerCarton;
    sheet.getCell(row, columns - 2).numFmt = quantityNumberFormat(
      item.qtyPerCarton,
    );
    sheet.getCell(row, columns - 1).value = item.unitPrice;
    sheet.getCell(row, columns).value =
      item.dimensions && item.cartonCbm !== null
        ? {
            formula: item.dimensions.join("*") + "/1000000",
            result: item.cartonCbm,
          }
        : item.cartonCbm;
    sheet.getCell(row, columns - 1).numFmt = moneyFormat(model.currency);
    sheet.getCell(row, columns).numFmt = "0.000";
  });
  const productImages = (
    options.prepareImage
      ? await Promise.all(
          model.items.map((item, index) =>
            options.prepareImage!(item.imageUrl, layout.productStart + index),
          ),
        )
      : await preflightDocumentImages(
          model.items,
          layout.productStart,
          options.confirmMissing,
        )
  ).filter((image): image is PreparedProductImage => Boolean(image));

  sheet.pageSetup.printArea = `A1:${columns === 9 ? "I" : "H"}${layout.lastProductRow}`;
  configureDocumentPrint(sheet, PRODUCT_START - 1);
  return preserveTemplatePackage(
    template,
    await workbook.xlsx.writeBuffer(),
    productImages,
    "document",
  );
}
