import { expect, it } from "vitest";
import { PDFDocument, PageSizes } from "pdf-lib";
import templateUrl from "@/assets/order-templates/ROMIKU_订单_模板.xlsx?url";
import { normalizeOrderExportModel } from "./orderExportModel";
import { renderOrderXlsx } from "./orderXlsxRenderer";
import { orderXlsxToPdf } from "./orderPdfRenderer";

it.each([4, 40])(
  "prints %i mixed-language items from the final workbook on A4",
  async (count) => {
    const template = await fetch(templateUrl).then((r) => r.arrayBuffer());
    const model = normalizeOrderExportModel(
      {
        document_number:
          count === 4 ? "ROMIKU-ORDER-ELIO-2026.10.16" : "OD261016001",
        currency: "CNY",
        document_date: "2026-10-16",
        deposit_percent: 30,
      },
      Array.from({ length: count }, (_, i) => ({
        id: "product-" + i,
        sku: "SKU-" + i,
        quantity: 12,
        unit_price: i === 0 ? 0 : 58,
        product_snapshot: {
          name: "美甲打磨机",
          specification: "Pink / 35,000 RPM",
        },
        packing_snapshot: { cartons: 1, qty_per_carton: 12 },
      })),
    );
    const xlsx = await renderOrderXlsx(model, template);
    const bytes = await orderXlsxToPdf(xlsx);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount() > 1).toBe(count === 40);
    for (const page of pdf.getPages())
      expect([page.getWidth(), page.getHeight()]).toEqual(PageSizes.A4);
  },
);
