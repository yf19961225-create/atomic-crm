import { expect, it } from "vitest";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import websiteTemplateUrl from "@/assets/quote-templates/ROMIKU_报价单_网站询盘来源模板.xlsx?url";
import templateUrl from "@/assets/quote-templates/ROMIKU_报价单_模板.xlsx?url";
import { normalizeQuoteExportModel } from "./quoteExportModel";
import { buildQuoteTemplateLayout, renderQuoteXlsx } from "./quoteXlsxRenderer";

const item = (position: number, imageUrl = "") => ({
  id: String(position),
  position,
  sku: `SKU-${position}`,
  unit_price: position + 0.5,
  product_snapshot: {
    name: `Saved product ${position}`,
    specification: `Saved spec ${position}`,
    image_url: imageUrl,
  },
  packing_snapshot: {
    qty_per_carton: position * 12,
    length_cm: 50,
    width_cm: 40,
    height_cm: 30,
  },
});

it.each([1, 5, 20])(
  "plans and renders exactly %i Quote product rows",
  async (count) => {
    const template = await fetch(templateUrl).then((response) =>
      response.arrayBuffer(),
    );
    const model = normalizeQuoteExportModel(
      {
        document_number: "RFQ260930001",
        document_date: "2026-09-30",
        currency: "CNY",
        terms_snapshot: {
          quote_export: { seller: { company_name: "Saved Quote Seller" } },
        },
      },
      Array.from({ length: count }, (_, index) => item(index + 1)),
    );
    const output = await renderQuoteXlsx(model, template);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(output);
    const sheet = workbook.getWorksheet("ROMIKU PI")!;
    const layout = buildQuoteTemplateLayout(count);
    const packageContents = await JSZip.loadAsync(output);
    const workbookXml = await packageContents
      .file("xl/workbook.xml")!
      .async("string");

    expect(layout).toEqual({ productStart: 9, lastProductRow: 8 + count });
    expect(sheet.getCell("H1").text).toContain("RFQ260930001\n2026.9.30");
    expect(sheet.getCell("C3").text).toBe("Saved Quote Seller");
    for (let col = 1; col <= 8; col++) {
      const border = sheet.getCell(1, col).border;
      expect(border.top?.style).toBe("thin");
      expect(border.left?.style).toBe(col === 1 ? "thin" : undefined);
      expect(border.right?.style).toBe(col === 8 ? "thin" : undefined);
    }
    expect(sheet.getCell("B9").text).toBe("SKU-1");
    expect(sheet.getCell(`B${layout.lastProductRow}`).text).toBe(
      `SKU-${count}`,
    );
    expect(sheet.getCell("G9").numFmt).toBe("¥#,##0.00;[Red]-¥#,##0.00");
    expect(sheet.getCell("H9").value).toEqual({
      formula: "50*40*30/1000000",
      result: 0.06,
    });
    expect(workbookXml).toMatch(
      new RegExp(
        `_xlnm\\.Print_Area[^>]*>[^<]*\\$A1:\\$H${layout.lastProductRow}`,
      ),
    );
    expect(workbookXml).toContain("&apos;ROMIKU PI&apos;!$8:$8");
    expect(workbookXml.match(/_xlnm\.Print_Titles/g)).toHaveLength(1);
    expect(sheet.pageSetup).toMatchObject({
      paperSize: 9,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
    });
  },
);

it("keeps the cropped template logo and appends a contained product drawing", async () => {
  const canvas = document.createElement("canvas");
  canvas.width = 120;
  canvas.height = 60;
  canvas.getContext("2d")!.fillRect(0, 0, 120, 60);
  const template = await fetch(templateUrl).then((response) =>
    response.arrayBuffer(),
  );
  const output = await renderQuoteXlsx(
    normalizeQuoteExportModel({ document_number: "RFQ260930002" }, [
      item(1, canvas.toDataURL("image/png")),
    ]),
    template,
  );
  const [source, rendered] = await Promise.all([
    JSZip.loadAsync(template),
    JSZip.loadAsync(output),
  ]);
  const sourceDrawing = await source
    .file("xl/drawings/drawing1.xml")!
    .async("string");
  const drawing = await rendered
    .file("xl/drawings/drawing1.xml")!
    .async("string");

  expect(drawing).toContain(
    sourceDrawing.match(
      /<xdr:twoCellAnchor\b[\s\S]*?<\/xdr:twoCellAnchor>/,
    )![0],
  );
  expect(drawing).toContain("Product image 1");
  expect(drawing).toContain("<xdr:col>3</xdr:col>");
  expect(drawing).toContain('noChangeAspect="1"');
  expect(
    Object.keys(rendered.files).filter(
      (path) => path.startsWith("xl/media/") && !rendered.files[path].dir,
    ),
  ).toHaveLength(2);
});

it.each([0.08, 0.125])(
  "writes the saved decimal CBM %s without integer rounding",
  async (cartonCbm) => {
    const template = await fetch(templateUrl).then((response) =>
      response.arrayBuffer(),
    );
    const output = await renderQuoteXlsx(
      normalizeQuoteExportModel({ document_number: "RFQ260930003" }, [
        {
          ...item(1),
          packing_snapshot: { qty_per_carton: 12, carton_cbm: cartonCbm },
        },
      ]),
      template,
    );
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(output);
    const sheet = workbook.getWorksheet("ROMIKU PI")!;

    expect(sheet.getCell("H9").value).toBe(cartonCbm);
    expect(sheet.getCell("H9").numFmt).toBe("0.000");
  },
);

it("exports only the saved final USD unit price without an FX column", async () => {
  const template = await fetch(templateUrl).then((response) =>
    response.arrayBuffer(),
  );
  const output = await renderQuoteXlsx(
    normalizeQuoteExportModel(
      { document_number: "RFQ260930004", currency: "USD" },
      [
        {
          ...item(1),
          unit_price: 0.7386,
        },
      ],
    ),
    template,
  );
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(output);
  const sheet = workbook.getWorksheet("ROMIKU PI")!;

  expect(sheet.columnCount).toBe(8);
  expect(sheet.getCell("G9").value).toBe(0.7386);
  expect(sheet.getCell("G9").numFmt).toBe("$#,##0.00;[Red]-$#,##0.00");
  expect(sheet.getCell("I9").value).toBeNull();
});

it.each([1, 5, 20])(
  "preserves both fixed template packages, buyer snapshots and requested quantities for %i rows",
  async (count) => {
    for (const website of [false, true]) {
      const template = await fetch(
        website ? websiteTemplateUrl : templateUrl,
      ).then((r) => r.arrayBuffer());
      const sourceWorkbook = new ExcelJS.Workbook();
      await sourceWorkbook.xlsx.load(template);
      const sourceSheet = sourceWorkbook.worksheets[0];
      const model = normalizeQuoteExportModel(
        {
          document_number: "RFQ261006099",
          document_date: "2026-10-06",
          source_website_inquiry_id: website ? "WI" : null,
          counterparty_snapshot: {
            company: "ABC Nails",
            contact_name: "Anna",
            whatsapp: "+57 300 123 4567",
            email: "anna@example.test",
          },
        },
        Array.from({ length: count }, (_, i) => ({
          ...item(i + 1),
          requested_quantity_snapshot: i === 1 ? null : 120.125,
        })),
      );
      const imageBytes = Uint8Array.from(
        atob(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8h8AAAAASUVORK5CYII=",
        ),
        (c) => c.charCodeAt(0),
      );
      const output = await renderQuoteXlsx(model, template, {
        prepareImage: async (_url, row) => ({
          row,
          width: 1,
          height: 1,
          extension: "png",
          buffer: imageBytes.buffer,
        }),
      });
      const w = new ExcelJS.Workbook();
      await w.xlsx.load(output);
      const sh = w.worksheets[0];
      const end = website ? 9 : 8;
      expect(sh.name).toBe("ROMIKU PI");
      expect(sh.getCell(1, end).text).toBe("RFQ261006099\n2026.10.6");
      expect(sh.getCell("F3").text).toBe("ABC Nails\nAnna");
      expect(sh.getCell("F5").text).toBe("+57 300 123 4567");
      expect(sh.getCell("F7").text).toBe("anna@example.test");
      expect(sh.getCell(8, website ? 6 : 5).text).toBe(
        sourceSheet.getCell(8, website ? 6 : 5).text,
      );
      if (website) {
        expect(sh.getCell("F9").value).toBe(120.125);
        if (count > 1) expect(sh.getCell("F10").value).toBeNull();
      }
      expect(sh.getCell(9, end - 2).value).toBe(12);
      expect(sh.getCell(9, end - 1).value).toBe(1.5);
      expect(sh.getCell(9, end).result).toBe(0.06);
      for (let c = 1; c <= end; c++) {
        expect(sh.getColumn(c).width).toBe(sourceSheet.getColumn(c).width);
        for (let index = 0; index < count; index++) {
          const original = sourceSheet.getCell(
            index === count - 1 ? 12 : index === 0 ? 9 : 10,
            c,
          );
          const cell = sh.getCell(9 + index, c);
          expect(cell.font).toEqual(original.font);
          expect(cell.fill).toEqual(original.fill);
          expect(cell.border).toEqual(original.border);
          expect(cell.alignment).toEqual(original.alignment);
        }
      }
      expect(sh.getRow(9).height).toBe(
        sourceSheet.getRow(count === 1 ? 12 : 9).height,
      );
      expect(sh.model.merges).toEqual(
        sourceSheet.model.merges.filter((r) => !r.includes("13")),
      );
      const [original, rendered] = await Promise.all([
        JSZip.loadAsync(template),
        JSZip.loadAsync(output),
      ]);
      for (const path of ["xl/theme/theme1.xml", "xl/media/image1.png"]) {
        if (original.file(path))
          expect(await rendered.file(path)!.async("base64")).toBe(
            await original.file(path)!.async("base64"),
          );
      }
      const originalDrawing = await original
        .file("xl/drawings/drawing1.xml")!
        .async("string");
      const drawing = await rendered
        .file("xl/drawings/drawing1.xml")!
        .async("string");
      expect(drawing).toContain(
        originalDrawing.match(
          /<xdr:twoCellAnchor\b[\s\S]*?<\/xdr:twoCellAnchor>/,
        )![0],
      );
      expect([...drawing.matchAll(/name="Product image /g)]).toHaveLength(
        count,
      );
      expect(drawing).toContain(`<xdr:row>${7 + count}</xdr:row>`);
      expect(sh.pageSetup.printArea).toBe(
        `A1:${website ? "I" : "H"}${8 + count}`,
      );
    }
  },
);

it.each(["direct", "website"] as const)(
  "exports clean historical specification in the %s template without changing cell style",
  async (kind) => {
    const template = await fetch(
      kind === "website" ? websiteTemplateUrl : templateUrl,
    ).then((response) => response.arrayBuffer());
    const saved = {
      ...item(1),
      product_snapshot: {
        ...item(1).product_snapshot,
        specification: "Specifications: 48W\n24LEDS",
      },
    };
    const model = normalizeQuoteExportModel(
      kind === "website" ? { source_website_inquiry_id: "wi" } : {},
      [saved],
    );
    const baseline = new ExcelJS.Workbook();
    await baseline.xlsx.load(
      await renderQuoteXlsx(
        {
          ...model,
          items: model.items.map((row) => ({
            ...row,
            specification: "Original",
          })),
        },
        template,
      ),
    );
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await renderQuoteXlsx(model, template));
    const sheet = workbook.getWorksheet("ROMIKU PI")!;
    expect(sheet.getCell("E9").value).toBe("48W\n24LEDS");
    expect(sheet.getCell("E9").style).toEqual(
      baseline.getWorksheet("ROMIKU PI")!.getCell("E9").style,
    );
    expect(sheet.pageSetup).toEqual(
      baseline.getWorksheet("ROMIKU PI")!.pageSetup,
    );
    expect(saved.product_snapshot.specification).toBe(
      "Specifications: 48W\n24LEDS",
    );
  },
);

it("changing internal document name leaves formal XLSX identity and template content unchanged", async () => {
  const header = {
    document_number: "RFQ261026001",
    document_date: "2026-10-31",
    counterparty_snapshot: { name: "Buyer", brand: "HISTORICAL BRAND" },
  };
  const rows = [
    {
      id: "name-test-line",
      sku: "005",
      customer_code: "BUYER-005",
      quantity: 2,
      unit_price: 5.5,
      position: 1,
      product_snapshot: { name: "Product" },
      packing_snapshot: {},
    },
  ];
  const before = normalizeQuoteExportModel(header, rows);
  const after = normalizeQuoteExportModel(
    { ...header, document_name: "Marianne 美甲灯 Tú" },
    rows,
  );
  expect(after).toEqual(before);
  const template = await fetch(templateUrl).then((r) => r.arrayBuffer());
  const output = await renderQuoteXlsx(after, template);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(output);
  expect(workbook.worksheets[0].getCell("H1").text).toContain("RFQ261026001");
  expect(workbook.worksheets[0].getCell("H1").text).not.toContain("Marianne");
});

it("retains numeric fractional and whole pack sizes in quote exports", async () => {
  const template = await fetch(templateUrl).then((response) =>
    response.arrayBuffer(),
  );
  const values = [24, 1.5, 0.25, 0];
  const model = normalizeQuoteExportModel(
    {},
    values.map((value, index) => ({
      ...item(index + 1),
      packing_snapshot: { qty_per_carton: value },
    })),
  );
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await renderQuoteXlsx(model, template));
  values.forEach((value, index) => {
    const cell = workbook.worksheets[0].getCell(9 + index, 6);
    expect(cell.value).toBe(value);
    expect(cell.numFmt).toBe(
      Number.isInteger(value) ? "#,##0" : "#,##0.0##############",
    );
  });
});

it("exports blank legacy saved specification as blank DESCRIPTION, never packaging", async () => {
  const records = ["RYP010", "RYP031", "RNB001", "NC008", "NC010"].map(
    (sku, index) => ({
      ...item(index + 1),
      sku,
      product_snapshot: {
        name: sku,
        specification: index % 2 ? null : "",
        image_url: "",
      },
      packing_snapshot: {
        description: "DO NOT EXPORT PACKAGING",
        qty_per_carton: 24,
        carton_cbm: 0.15,
      },
    }),
  );
  const model = normalizeQuoteExportModel({}, records);
  const buffer = await renderQuoteXlsx(
    model,
    await fetch(templateUrl).then((r) => r.arrayBuffer()),
  );
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  for (let index = 0; index < records.length; index++)
    expect(workbook.worksheets[0].getCell(index + 9, 5).value ?? "").toBe("");
});
