import ExcelJS from "exceljs";
import { PDFDocument, PageSizes } from "pdf-lib";
import { it, expect } from "vitest";
import quote from "@/assets/quote-templates/ROMIKU_报价单_模板.xlsx?url";
import pi from "@/assets/pi-templates/ROMIKU_PI_模板.xlsx?url";
import packing from "@/assets/packing-templates/ROMIKU_装箱单_模板.xlsx?url";
import production from "@/assets/production-templates/ROMIKU生产单模板.xlsx?url";
import { normalizeQuoteExportModel } from "../quotes/quoteExportModel";
import { renderQuoteXlsx } from "../quotes/quoteXlsxRenderer";
import { normalizePiExportModel } from "./piExportModel";
import { renderPiXlsx } from "./piXlsxRenderer";
import { normalizePackingExportModel } from "../packing/packingExportModel";
import { renderPackingXlsx } from "../packing/packingXlsxRenderer";
import { normalizeProductionExportModel } from "../production/productionExportModel";
import { renderProductionXlsx } from "../production/productionXlsxRenderer";
import { documentXlsxToPdf } from "./orderPdfRenderer";

const templates = { quote, pi, packing, production };
const kinds = ["quote", "pi", "packing", "production"] as const;
it.each(kinds)(
  "uses the saved %s print area, cached results and pagination",
  async (kind) => {
    const template = await fetch(templates[kind]).then((r) => r.arrayBuffer());
    const image_url = document.createElement("canvas").toDataURL();
    for (const count of [1, 42]) {
      const box = {
        cartons: 2,
        qty_per_carton: 10,
        length_cm: 50,
        width_cm: 40,
        height_cm: 30,
        carton_weight_kg: 10,
      };
      const items = Array.from({ length: count }, (_, i) => ({
        id: "item-" + i,
        position: i + 1,
        sku: "TEST-" + i,
        quantity: 20,
        unit_price: 10,
        product_snapshot: { name: "样品", image_url },
        packing_snapshot: box,
        packaging_snapshot: box,
        ...box,
        total_cbm: 0.12,
        total_weight_kg: 20,
      }));
      const header = {
        document_number: "ROMIKU-TEST-LONG-2026.10.16",
        document_date: "2026-10-16",
        total: 200 * count,
        deposit_percent: 30,
      };
      const output = await {
        quote: () =>
          renderQuoteXlsx(normalizeQuoteExportModel(header, items), template),
        pi: () => renderPiXlsx(normalizePiExportModel(header, items), template),
        packing: () =>
          renderPackingXlsx(
            normalizePackingExportModel(header, items),
            template,
          ),
        production: () =>
          renderProductionXlsx(
            normalizeProductionExportModel(header, items),
            template,
          ),
      }[kind]();
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(output);
      const sh = book.worksheets[0];
      const checks: Record<string, number> = {
        quote: { A9: 1, H9: 0.06 },
        pi: {
          H9: 20,
          J9: 200,
          ["J" + (count + 11)]: 200 * count,
          ["J" + (count + 13)]: 140 * count,
        },
        packing: {
          I9: 20,
          M9: 0.06,
          O9: 0.12,
          P9: 20,
          ["P" + (count + 11)]: 20 * count,
        },
        production: { H4: 20, ["H" + (count + 4)]: 20 * count },
      }[kind];
      for (const [key, value] of Object.entries(checks)) {
        expect(sh.getCell(key).formula).toBeTruthy();
        expect(sh.getCell(key).result).toBeCloseTo(value);
      }
      const pdf = await PDFDocument.load(await documentXlsxToPdf(output, kind));
      expect(pdf.getPageCount() > 1).toBe(count > 1);
      for (const page of pdf.getPages())
        expect([page.getWidth(), page.getHeight()]).toEqual(
          kind === "packing" ? [...PageSizes.A4].reverse() : PageSizes.A4,
        );
    }
  },
  20000,
);
