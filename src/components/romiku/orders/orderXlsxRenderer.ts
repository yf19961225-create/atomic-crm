import { archiveUrl, type ImageLine } from "../products/documentArchive.js";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import type { OrderExportModel } from "./orderExportModel.js";

// The fixed template keeps the product header at row 9; item rows begin at 10.
const PRODUCT_START = 10,
  TEMPLATE_SUMMARY = 29,
  TEMPLATE_LAST_ROW = 42;
const FALLBACK_PRODUCT_ROW_HEIGHT = 65;
// WPS may paint a small strip of the next drawing below a page break.
const DOCUMENT_IMAGE_PADDING = 14;
const TEMPLATE_IMAGE_PADDING = 5;
const EMUS_PER_PIXEL = 9_525;
const columnWidthPixels = (width: number) =>
  Math.floor(((256 * width + Math.floor(128 / 7)) / 256) * 7);
export const moneyFormat = (currency: "USD" | "CNY") =>
  currency === "CNY"
    ? "¥#,##0.00;[Red]-¥#,##0.00"
    : "$#,##0.00;[Red]-$#,##0.00";
// An optional fractional part alone can leave a visible decimal separator in Excel.
export function quantityNumberFormat(value: number | null, grouped = true) {
  const integer = grouped ? "#,##0" : "0";
  return value === null || Number.isInteger(value)
    ? integer
    : integer + ".0##############";
}
export type RowStyle = {
  height?: number;
  styles: Array<Partial<ExcelJS.Style> | undefined>;
};
export const captureStyle = (
  sheet: ExcelJS.Worksheet,
  row: number,
  columnCount = 10,
): RowStyle => ({
  height: sheet.getRow(row).height,
  styles: Array.from({ length: columnCount + 1 }, (_, column) =>
    column ? { ...sheet.getRow(row).getCell(column).style } : undefined,
  ),
});
export const applyStyle = (
  sheet: ExcelJS.Worksheet,
  row: number,
  source: RowStyle,
  columnCount = 10,
) => {
  const target = sheet.getRow(row);
  target.height = source.height ?? FALLBACK_PRODUCT_ROW_HEIGHT;
  for (let column = 1; column <= columnCount; column++) {
    const cell = target.getCell(column);
    cell.value = null;
    cell.style = { ...source.styles[column] };
  }
};
export const unmerge = (sheet: ExcelJS.Worksheet, range: string) => {
  try {
    sheet.unMergeCells(range);
  } catch {
    /* dynamic merge may be absent */
  }
};
export const clearResidualDynamicMerges = (
  sheet: ExcelJS.Worksheet,
  firstRow: number,
  lastRow: number,
) => {
  // ExcelJS spliceRows can leave merge-map entries whose shifted cells were
  // already unmerged. Remove only those stale entries before rebuilding the
  // dynamic template region.
  const merges = (
    sheet as unknown as {
      _merges: Record<
        string,
        { top: number; bottom: number; left: number; right: number }
      >;
    }
  )._merges;
  for (const [master, merge] of Object.entries(merges))
    if (merge.top <= lastRow && merge.bottom >= firstRow) delete merges[master];
};
// WPS does not auto-fit wrapped text in merged cells. Estimate in points,
// keeping the template height as a floor and the XLSX row limit as a ceiling.
function fitDocumentRows(sheet: ExcelJS.Worksheet, headerRow: number) {
  const columns = sheet.columnCount;
  sheet.eachRow((row, index) => {
    if (index < 3 || index === headerRow) return;
    row.eachCell((cell, col) => {
      if (cell.master !== cell) return;
      let end = col;
      if (cell.isMerged) {
        while (end < columns && row.getCell(end + 1).master === cell) end++;
        // ExcelJS copies the leftmost cell's border across a new merge.
        if (index > headerRow) {
          const edge = { style: "thin" } as const;
          cell.border = {
            left: edge,
            right: edge,
            top: edge,
            bottom: edge,
            ...cell.border,
          };
        }
      }
      const size = cell.font?.size ?? 11;
      let width = 0;
      for (let j = col; j <= end; j++)
        width += columnWidthPixels(sheet.getColumn(j).width ?? 8.43) * 0.75;
      if (typeof cell.value === "number" || typeof cell.result === "number") {
        const extra = /[¥$]/.test(cell.numFmt ?? "") ? 5 : 0;
        if ((cell.text.length + extra) * size * 0.58 > width - 6)
          cell.alignment = {
            ...cell.alignment,
            wrapText: false,
            shrinkToFit: true,
          };
        return;
      }
      if (
        typeof cell.value !== "string" ||
        !cell.value ||
        !cell.alignment?.wrapText
      )
        return;
      const lines = cell.value.split(/\r?\n/).reduce((count, line) => {
        let em = 0;
        for (const char of line) em += char.codePointAt(0)! > 255 ? 1 : 0.56;
        return (
          count + Math.max(1, Math.ceil((em * size) / Math.max(1, width - 6)))
        );
      }, 0);
      if (lines < 2) return;
      const required = Math.ceil(lines * size * (lines <= 3 ? 1.23 : 1.5) + 2);
      if (required > (row.height ?? 0)) {
        row.height = Math.min(409, required);
        if (required > 409)
          cell.font = {
            ...cell.font,
            size: Math.max(1, Math.floor(404 / (lines * 1.5))),
          };
      }
    });
  });
}

// Only repeat the product headings. WPS otherwise inherits a fixed scale or
// fits the entire document vertically, even for hundreds of products.
export function configureDocumentPrint(
  sheet: ExcelJS.Worksheet,
  headerRow: number,
) {
  fitDocumentRows(sheet, headerRow);
  sheet.pageSetup = {
    printArea: sheet.pageSetup.printArea,
    printTitlesRow: `${headerRow}:${headerRow}`,
    paperSize: 9,
    orientation: "portrait",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    verticalCentered: false,
    margins: {
      left: 0.25,
      right: 0.25,
      top: 0.25,
      bottom: 0.25,
      header: 0.1,
      footer: 0.1,
    },
  };
  sheet.views = [
    {
      state: "normal",
      activeCell: "A1",
      zoomScale: sheet.views[0]?.zoomScale ?? 85,
    },
  ];
}
export const formatDate = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? `${match[1]}.${Number(match[2])}.${Number(match[3])}` : value;
};

export type OrderTemplateLayout = {
  productStart: number;
  summaryStart: number;
  freightRow: number;
  totalAmountRow: number;
  depositRow: number;
  balanceRow: number;
  termsTitleRow: number;
  termRows: number[];
};
/** The sole row-coordinate planner for the dynamic portion of the fixed template. */
export function buildOrderTemplateLayout(
  itemCount: number,
  terms: number | boolean,
): OrderTemplateLayout {
  const termCount =
    typeof terms === "boolean" ? (terms ? 8 : 7) : Math.max(0, terms);
  const summaryStart = PRODUCT_START + Math.max(1, itemCount);
  const freightRow = summaryStart + 1,
    totalAmountRow = summaryStart + 2,
    depositRow = summaryStart + 3,
    balanceRow = summaryStart + 4,
    termsTitleRow = summaryStart + 5;
  return {
    productStart: PRODUCT_START,
    summaryStart,
    freightRow,
    totalAmountRow,
    depositRow,
    balanceRow,
    termsTitleRow,
    termRows: Array.from(
      { length: termCount },
      (_, i) => termsTitleRow + 1 + i,
    ),
  };
}

type ImageDimensions = { width: number; height: number };

/** Reads source pixels from PNG/JPEG bytes without relying on browser decoders. */
const naturalImageDimensions = (buffer: ArrayBuffer): ImageDimensions => {
  const bytes = new Uint8Array(buffer);
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    const view = new DataView(buffer);
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8)
    throw new Error("Unsupported product image format");
  for (let offset = 2; offset + 8 < bytes.length; ) {
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    const length = (bytes[offset] << 8) | bytes[offset + 1];
    const isStartOfFrame =
      marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isStartOfFrame)
      return {
        height: (bytes[offset + 3] << 8) | bytes[offset + 4],
        width: (bytes[offset + 5] << 8) | bytes[offset + 6],
      };
    if (length < 2) break;
    offset += length;
  }
  throw new Error("Unable to read product image dimensions");
};

export type PreparedProductImage = ImageDimensions & {
  /** Zero-based target column; existing commercial templates default to D. */
  column?: number;
  row: number;
  buffer: ArrayBuffer;
  extension: "png" | "jpeg";
};

export async function prepareProductImage(
  imageUrl: string,
  row: number,
  archived = false,
): Promise<PreparedProductImage | undefined> {
  if (!imageUrl) return undefined;
  try {
    // Public, configured product CDN supports browser CORS. Never forward CRM credentials.
    // Keep the server-side proxy's hostname restriction unchanged.
    const directCdn =
      /^https:\/\/res\.cloudinary\.com\/dujtss32z\/image\/upload\//.test(
        imageUrl,
      );
    const response = await fetch(
      archived || imageUrl.startsWith("data:") || directCdn
        ? imageUrl
        : `/api/order-export-image?url=${encodeURIComponent(imageUrl)}`,
      {
        signal: AbortSignal.timeout(12000),
        ...(directCdn || archived
          ? {
              credentials: "omit" as const,
              referrerPolicy: "no-referrer" as const,
            }
          : {}),
      },
    );
    if (!response.ok) throw new Error(`image_http_${response.status}`);
    let blob = await response.blob();
    if (
      typeof createImageBitmap === "function" &&
      /^image\/(png|jpe?g)$/i.test(blob.type)
    ) {
      const check = await createImageBitmap(blob);
      check.close();
    }
    if (!/^image\/(png|jpe?g)$/i.test(blob.type)) {
      const bitmap = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
      bitmap.close();
      blob = await canvas.convertToBlob({ type: "image/png" });
    }
    const imageBuffer = await blob.arrayBuffer();
    const serverWidth = Number(response.headers.get("X-Image-Width"));
    const serverHeight = Number(response.headers.get("X-Image-Height"));
    const natural =
      serverWidth > 0 && serverHeight > 0
        ? { width: serverWidth, height: serverHeight }
        : naturalImageDimensions(imageBuffer);
    return {
      ...natural,
      row,
      buffer: imageBuffer,
      extension: blob.type.includes("png") ? "png" : "jpeg",
    };
  } catch {
    console.warn("[order-xlsx] product snapshot image unavailable", {
      row,
      ...(archived ? {} : { imageUrl }),
    });
    return undefined;
  }
}

/** Same-SKU image recovery only; never enrich saved names, prices or specifications. */
export async function prepareSnapshotProductImage(
  imageUrl: string,
  sku: string,
  row: number,
): Promise<PreparedProductImage | undefined> {
  const primary = await prepareProductImage(imageUrl, row);
  if (primary) return primary;
  if (!sku) return undefined;
  try {
    const response = await fetch(
      `/api/product-images?${new URLSearchParams({ skus: sku })}`,
      { signal: AbortSignal.timeout(10000) },
    );
    if (response.ok) {
      const body = (await response.json()) as {
        images?: Record<string, string>;
      };
      const exact = body.images?.[sku];
      if (typeof exact === "string" && exact && exact !== imageUrl) {
        const recovered = await prepareProductImage(exact, row);
        if (recovered) return recovered;
      }
    }
  } catch {
    /* Preserve the original snapshot; report unavailable pixels below. */
  }
  if (imageUrl)
    throw new Error(
      `产品 ${sku} 的已保存图片及同货号回退图片无法读取，请检查图片后重试导出。`,
    );
  return undefined;
}

// Resolve and validate once before writing the file. Keep row order even on failures.
export async function preflightDocumentImages(
  lines: ImageLine[],
  start: number,
  confirmMissing?: (message: string) => boolean,
  library?: (sku: string) => Promise<string | undefined>,
) {
  const urls = await Promise.all(lines.map(archiveUrl));
  const result: Array<PreparedProductImage | undefined> = Array(
    lines.length,
  ).fill(undefined);
  let next = 0;
  const cache = new Map<string, Promise<PreparedProductImage | undefined>>();
  async function load(line: ImageLine, url: string | undefined, row: number) {
    if (url) {
      const saved = await prepareProductImage(url, row, true);
      if (saved) return saved;
    }
    const image = await prepareSnapshotProductImage(
      line.imageUrl,
      line.sku,
      row,
    );
    if (image || !library || !line.sku) return image;
    const fallback = await library(line.sku);
    return fallback ? prepareProductImage(fallback, row) : undefined;
  }
  async function work() {
    while (next < lines.length) {
      const index = next++;
      const line = lines[index],
        url = urls[index];
      const key = JSON.stringify([url, line.sku, line.imageUrl]);
      if (!cache.has(key))
        cache.set(
          key,
          load(line, url, start + index).catch(() => undefined),
        );
      const image = await cache.get(key);
      if (image) result[index] = { ...image, row: start + index };
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, lines.length) }, work));
  const failed: string[] = [],
    empty: string[] = [];
  lines.forEach((line, index) => {
    if (result[index]) return;
    const label = `第 ${index + 1} 行（${line.sku || "无货号"}）`;
    if (line.imageUrl || urls[index]) failed.push(label);
    else empty.push(label);
  });
  if (failed.length)
    throw new Error(
      "图片检查未通过，已停止导出。无法读取图片的产品为" +
        failed.join("、") +
        (empty.length ? "。另有未配图产品" + empty.join("、") : "") +
        "。请检查网络或产品库图片后重试。",
    );
  if (
    empty.length &&
    confirmMissing &&
    !confirmMissing(
      "以下产品没有匹配到图片，继续导出时图片栏将留空。\n" +
        empty.join("、") +
        "\n是否继续导出？",
    )
  )
    throw new Error("已取消导出。");
  return result;
}

const textPart = async (zip: JSZip, path: string) =>
  (await zip.file(path)?.async("string")) || "";

const maxRelationshipId = (xml: string) =>
  Math.max(
    0,
    ...[...xml.matchAll(/\bId="rId(\d+)"/g)].map((m) => Number(m[1])),
  );
const maxShapeId = (xml: string) =>
  Math.max(
    0,
    ...[...xml.matchAll(/<xdr:cNvPr\b[^>]*\bid="(\d+)"/g)].map((m) =>
      Number(m[1]),
    ),
  );
const rowHeightPoints = (worksheetXml: string, row: number) =>
  Number(
    worksheetXml.match(
      new RegExp(`<row\\b[^>]*\\br="${row}"[^>]*\\bht="([^"]+)"`),
    )?.[1] || FALLBACK_PRODUCT_ROW_HEIGHT,
  );
const packageProductAnchor = (
  image: PreparedProductImage,
  photoColumnWidth: number,
  relationshipId: number,
  shapeId: number,
  productIndex: number,
  worksheetXml: string,
  padding: number,
) => {
  const cellWidth = photoColumnWidth;
  const cellHeight = rowHeightPoints(worksheetXml, image.row) * (96 / 72);
  const availableWidth = Math.max(1, cellWidth - padding * 2);
  const availableHeight = Math.max(1, cellHeight - padding * 2);
  const scale = Math.min(
    availableWidth / image.width,
    availableHeight / image.height,
  );
  const width = image.width * scale;
  const height = image.height * scale;
  const widthEmu = Math.floor(width * EMUS_PER_PIXEL);
  const heightEmu = Math.floor(height * EMUS_PER_PIXEL);
  const cellWidthEmu = Math.floor(cellWidth * EMUS_PER_PIXEL);
  const cellHeightEmu = Math.floor(cellHeight * EMUS_PER_PIXEL);
  const colOffEmu = Math.max(
    padding * EMUS_PER_PIXEL,
    Math.floor((cellWidthEmu - widthEmu) / 2),
  );
  const rowOffEmu = Math.max(
    padding * EMUS_PER_PIXEL,
    Math.floor((cellHeightEmu - heightEmu) / 2),
  );
  return `<xdr:oneCellAnchor><xdr:from><xdr:col>${image.column ?? 3}</xdr:col><xdr:colOff>${colOffEmu}</xdr:colOff><xdr:row>${image.row - 1}</xdr:row><xdr:rowOff>${rowOffEmu}</xdr:rowOff></xdr:from><xdr:ext cx="${widthEmu}" cy="${heightEmu}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${shapeId}" name="Product image ${productIndex}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${relationshipId}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${widthEmu}" cy="${heightEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`;
};

/**
 * ExcelJS cannot round-trip the template's cropped logo or its native print
 * setup. Keep its generated dynamic cell region, then restore those untouched
 * OOXML parts and append only the new product-image anchors/relationships.
 */
export async function preserveTemplatePackage(
  template: ArrayBuffer,
  rendered: ArrayBuffer,
  productImages: PreparedProductImage[],
  printMode: "template" | "document",
): Promise<ArrayBuffer> {
  const [source, output] = await Promise.all([
    JSZip.loadAsync(template),
    JSZip.loadAsync(rendered),
  ]);
  const drawingPath = "xl/drawings/drawing1.xml";
  const relationshipPath = "xl/drawings/_rels/drawing1.xml.rels";
  const worksheetPath = "xl/worksheets/sheet1.xml";
  const [sourceWorksheet, outputWorksheet] = await Promise.all([
    textPart(source, worksheetPath),
    textPart(output, worksheetPath),
  ]);
  const [sourceDrawing, sourceRelationships] = await Promise.all([
    textPart(source, drawingPath),
    textPart(source, relationshipPath),
  ]);
  const photoColumnWidth = columnWidthPixels(
    Number(
      sourceWorksheet.match(
        /<col\b[^>]*\bmin="4"[^>]*\bwidth="([^"]+)"/,
      )?.[1] || 8.43,
    ),
  );
  const firstRelationshipId = maxRelationshipId(sourceRelationships) + 1;
  const firstShapeId = maxShapeId(sourceDrawing) + 1;
  const existingImageNumbers = Object.keys(source.files)
    .map((path) => Number(/xl\/media\/image(\d+)\./.exec(path)?.[1]))
    .filter(Number.isFinite);
  const firstImageNumber = Math.max(0, ...existingImageNumbers) + 1;
  const productAnchors = productImages.map((image, index) =>
    packageProductAnchor(
      image,
      image.column === undefined
        ? photoColumnWidth
        : columnWidthPixels(
            Number(
              [...sourceWorksheet.matchAll(/<col\b[^>]*\/>/g)]
                .map(([column]) => ({
                  min: Number(column.match(/\bmin="(\d+)"/)?.[1]),
                  max: Number(column.match(/\bmax="(\d+)"/)?.[1]),
                  width: Number(column.match(/\bwidth="([^"]+)"/)?.[1]),
                }))
                .find(
                  (column) =>
                    column.min <= image.column! + 1 &&
                    column.max >= image.column! + 1,
                )?.width || 8.43,
            ),
          ),
      firstRelationshipId + index,
      firstShapeId + index,
      index + 1,
      outputWorksheet,
      printMode === "document"
        ? DOCUMENT_IMAGE_PADDING
        : TEMPLATE_IMAGE_PADDING,
    ),
  );
  if (sourceDrawing)
    output.file(
      drawingPath,
      sourceDrawing.replace(
        "</xdr:wsDr>",
        `${productAnchors.join("")}</xdr:wsDr>`,
      ),
    );
  if (sourceRelationships)
    output.file(
      relationshipPath,
      sourceRelationships.replace(
        "</Relationships>",
        `${productImages
          .map(
            (image, index) =>
              `<Relationship Id="rId${firstRelationshipId + index}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image${firstImageNumber + index}.${image.extension}"/>`,
          )
          .join("")}</Relationships>`,
      ),
    );
  // Production templates may have no logo/drawing parts. Bootstrap the same
  // package-level anchors rather than adding a separate image renderer.
  if (!sourceDrawing && productImages.length) {
    output.file(
      drawingPath,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${productAnchors.join("")}</xdr:wsDr>`,
    );
    output.file(
      relationshipPath,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${productImages.map((image, index) => `<Relationship Id="rId${firstRelationshipId + index}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image${firstImageNumber + index}.${image.extension}"/>`).join("")}</Relationships>`,
    );
    const sheetRelationsPath = "xl/worksheets/_rels/sheet1.xml.rels";
    const sheetRelations =
      (await textPart(output, sheetRelationsPath)) ||
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`;
    const drawingRelationId = maxRelationshipId(sheetRelations) + 1;
    output.file(
      sheetRelationsPath,
      sheetRelations.replace(
        "</Relationships>",
        `<Relationship Id="rId${drawingRelationId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>`,
      ),
    );
    output.file(
      worksheetPath,
      outputWorksheet.replace(
        "</worksheet>",
        `<drawing r:id="rId${drawingRelationId}"/></worksheet>`,
      ),
    );
  }
  productImages.forEach((image, index) =>
    output.file(
      `xl/media/image${firstImageNumber + index}.${image.extension}`,
      image.buffer,
    ),
  );
  const contentTypesPath = "[Content_Types].xml";
  let contentTypes = await textPart(source, contentTypesPath);
  for (const extension of new Set(
    productImages.map((image) => image.extension),
  )) {
    if (!contentTypes.includes(`Extension="${extension}"`))
      contentTypes = contentTypes.replace(
        "</Types>",
        `<Default Extension="${extension}" ContentType="image/${extension === "jpeg" ? "jpeg" : "png"}"/></Types>`,
      );
  }
  if (
    !sourceDrawing &&
    productImages.length &&
    !contentTypes.includes('PartName="/xl/drawings/drawing1.xml"')
  )
    contentTypes = contentTypes.replace(
      "</Types>",
      '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>',
    );
  if (contentTypes) output.file(contentTypesPath, contentTypes);

  if (printMode === "template") {
    const sourceMargins = sourceWorksheet.match(/<pageMargins\b[^>]*\/>/)?.[0];
    const sourceSetup = sourceWorksheet.match(/<pageSetup\b[^>]*\/>/)?.[0];
    const sourceSheetPr = sourceWorksheet.match(
      /<sheetPr\b[^>]*(?:\/>|>[\s\S]*?<\/sheetPr>)/,
    )?.[0];
    const sourceSheetViews = sourceWorksheet.match(
      /<sheetViews\b[^>]*>[\s\S]*?<\/sheetViews>/,
    )?.[0];
    const sourcePrintOptions = sourceWorksheet.match(
      /<printOptions\b[^>]*\/>/,
    )?.[0];
    if (outputWorksheet && sourceMargins && sourceSetup) {
      const preservedWorksheet = (await textPart(output, worksheetPath))
        .replace(/<pageMargins\b[^>]*\/>/, sourceMargins)
        .replace(/<pageSetup\b[^>]*\/>/, sourceSetup)
        .replace(
          /<sheetPr\b[^>]*(?:\/>|>[\s\S]*?<\/sheetPr>)/,
          sourceSheetPr || "",
        )
        .replace(
          /<sheetViews\b[^>]*>[\s\S]*?<\/sheetViews>/,
          sourceSheetViews || "",
        )
        .replace(/<printOptions\b[^>]*\/>/, sourcePrintOptions || "");
      output.file(worksheetPath, preservedWorksheet);
    }
  }
  return output.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
}

function writeOrderHeader(sheet: ExcelJS.Worksheet, model: OrderExportModel) {
  const labels = sheet.getCell("I1");
  const values = sheet.getCell("J1");
  const number = model.documentNumber.replace(/[\r\n]+/g, " ");
  const date = formatDate(model.documentDate);
  const size = values.font.size ?? 16;
  const width = (col: number) =>
    columnWidthPixels(sheet.getColumn(col).width ?? 8.43) * 0.75;
  const units = (text: string) =>
    Array.from(text).reduce(
      (sum, ch) =>
        sum + (ch.codePointAt(0)! > 255 ? 1 : /[A-Z]/.test(ch) ? 0.8 : 0.58),
      0,
    );
  if (units(number) * size <= width(10) - 8) {
    values.value = `${number}\n${date}`;
    return;
  }
  // Keep each label on the same line as its value, without widening the product columns.
  const [orderLabel, dateLabel] = labels.text.split(/\r?\n/);
  const line = `${orderLabel} ${number}`;
  const right = values.border.right;
  sheet.mergeCells("I1:J1");
  labels.value = `${line}\n${dateLabel} ${date}`;
  labels.font = {
    ...labels.font,
    size: Math.max(
      9,
      Math.min(size, Math.floor((width(9) + width(10) - 12) / units(line))),
    ),
  };
  labels.alignment = {
    ...labels.alignment,
    horizontal: "right",
    vertical: "bottom",
    wrapText: true,
  };
  values.style = { ...labels.style, border: { ...labels.border, right } };
}

/** Uses saved snapshot data only and reconstructs the template's dynamic merged region. */
export async function renderOrderXlsx(
  model: OrderExportModel,
  template: ArrayBuffer,
  options: { confirmMissing?: (message: string) => boolean } = {},
): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(template);
  workbook.calcProperties.fullCalcOnLoad = true;
  const sheet = workbook.worksheets[0];
  const templateLayout = buildOrderTemplateLayout(
    TEMPLATE_SUMMARY - PRODUCT_START,
    8,
  );
  const paymentTitle = (row: number, key: string) => {
    const title = sheet.getCell(row, 1).text;
    const percentage = model.moneyRows
      .find((entry) => entry.key === key)
      ?.label.match(/[\d.]+%/)?.[0];
    return percentage ? title.replace(/[\d.]+%/, percentage) : title;
  };
  const titles = {
    totalCtn: sheet.getCell(TEMPLATE_SUMMARY, 1).text,
    subtotal: sheet.getCell(TEMPLATE_SUMMARY, 7).text,
    freight: sheet.getCell(templateLayout.freightRow, 1).text,
    total: sheet.getCell(templateLayout.totalAmountRow, 1).text,
    deposit: paymentTitle(templateLayout.depositRow, "deposit"),
    balance: paymentTitle(templateLayout.balanceRow, "balance"),
    terms: sheet.getCell(templateLayout.termsTitleRow, 1).text,
    labels: templateLayout.termRows.map((row) => sheet.getCell(row, 2).text),
  };
  const styles = {
    product: captureStyle(sheet, PRODUCT_START),
    summary: captureStyle(sheet, TEMPLATE_SUMMARY),
    freight: captureStyle(sheet, templateLayout.freightRow),
    total: captureStyle(sheet, templateLayout.totalAmountRow),
    deposit: captureStyle(sheet, templateLayout.depositRow),
    balance: captureStyle(sheet, templateLayout.balanceRow),
    termsTitle: captureStyle(sheet, templateLayout.termsTitleRow),
    term: captureStyle(sheet, templateLayout.termRows[0]),
  };
  for (const range of Object.values(sheet.model.merges)) {
    if (
      typeof range === "string" &&
      Number(range.match(/\d+/)?.[0]) >= PRODUCT_START
    )
      unmerge(sheet, range);
  }
  const layout = buildOrderTemplateLayout(
    model.items.length,
    model.terms.length,
  );
  const lastDynamicRow = layout.termRows.at(-1) ?? layout.balanceRow;
  const dynamicRows = lastDynamicRow - PRODUCT_START + 1;
  sheet.spliceRows(
    PRODUCT_START,
    TEMPLATE_LAST_ROW - PRODUCT_START + 1,
    ...Array.from({ length: dynamicRows }, () => []),
  );
  clearResidualDynamicMerges(
    sheet,
    PRODUCT_START,
    Math.max(TEMPLATE_LAST_ROW, lastDynamicRow),
  );
  sheet.name = model.worksheetName;
  writeOrderHeader(sheet, model);
  // A8:B8 is the template-owned REQUIREMENTS title. Its merged C8:J8 region
  // is the saved Order notes content and must not source any live data.
  sheet.getCell("C8").value = model.requirements;
  [
    model.seller.company_name,
    model.seller.address,
    model.seller.tel_whatsapp,
    model.seller.website,
    model.seller.email,
  ].forEach((value, i) => {
    sheet.getCell(3 + i, 3).value = value;
  });
  [
    model.buyer.company_name,
    model.buyer.address,
    model.buyer.tel_whatsapp,
    model.buyer.website,
    model.buyer.email,
  ].forEach((value, i) => {
    sheet.getCell(3 + i, 8).value = value;
  });
  model.items.forEach((item, i) => {
    const row = layout.productStart + i;
    applyStyle(sheet, row, styles.product);
    sheet.getCell(row, 1).value = item.position;
    // ITEM.NO uses the saved display choice without changing the template cell.
    // A missing buyer code is deliberately blank; it never falls back to our SKU.
    sheet.getCell(row, 2).value = model.customerCodeVisible
      ? item.customerCode || null
      : item.sku;
    sheet.getCell(row, 3).value = item.name;
    sheet.getCell(row, 5).value = item.specification;
    sheet.getCell(row, 6).value = item.cartons;
    sheet.getCell(row, 7).value = item.qtyPerCarton;
    sheet.getCell(row, 7).numFmt = quantityNumberFormat(item.qtyPerCarton);
    // Partial cartons and manually overridden quantities must survive recalculation.
    const packed = item.cartons * item.qtyPerCarton;
    sheet.getCell(row, 8).value =
      item.cartons > 0 &&
      item.qtyPerCarton > 0 &&
      Math.abs(packed - item.quantity) < 1e-9
        ? { formula: `F${row}*G${row}`, result: item.quantity }
        : item.quantity;
    sheet.getCell(row, 9).value = item.unitPrice;
    sheet.getCell(row, 10).value = {
      formula: `ROUND(ROUND(H${row},4)*ROUND(I${row},4),2)`,
      result: item.amount,
    };
    sheet.getCell(row, 9).numFmt = moneyFormat(model.currency);
    sheet.getCell(row, 10).numFmt = moneyFormat(model.currency);
  });
  const productImages = (
    await preflightDocumentImages(
      model.items,
      layout.productStart,
      options.confirmMissing,
    )
  ).filter((image): image is PreparedProductImage => Boolean(image));
  const amounts = new Map(model.moneyRows.map((row) => [row.key, row.amount]));
  const lastProduct = layout.summaryStart - 1;
  const subtotal = amounts.get("subtotal") ?? 0;
  const freight = amounts.get("freight") ?? 0;
  const total = amounts.get("total") ?? 0;
  // The fixed template has no separate expense or discount rows. Keep the saved
  // net adjustment (including legacy totals) in cents, independent of later edits.
  const adjustment =
    (Math.round(total * 100) -
      Math.round(subtotal * 100) -
      Math.round(freight * 100)) /
    100;
  const adjustmentTerm = adjustment
    ? `${adjustment > 0 ? "+" : ""}${adjustment}`
    : "";
  applyStyle(sheet, layout.summaryStart, styles.summary);
  sheet.mergeCells(`A${layout.summaryStart}:E${layout.summaryStart}`);
  sheet.mergeCells(`G${layout.summaryStart}:I${layout.summaryStart}`);
  sheet.getCell(layout.summaryStart, 1).value = titles.totalCtn;
  sheet.getCell(layout.summaryStart, 6).value = {
    formula: `SUM(F${layout.productStart}:F${lastProduct})`,
    result: model.items.reduce((sum, item) => sum + item.cartons, 0),
  };
  sheet.getCell(layout.summaryStart, 7).value = titles.subtotal;
  sheet.getCell(layout.summaryStart, 10).value = {
    formula: `ROUND(SUM(J${layout.productStart}:J${lastProduct}),2)`,
    result: subtotal,
  };
  sheet.getCell(layout.summaryStart, 10).numFmt = moneyFormat(model.currency);
  const summary = (
    row: number,
    style: RowStyle,
    title: string,
    amount: number,
    formula?: string,
  ) => {
    applyStyle(sheet, row, style);
    sheet.mergeCells(`A${row}:I${row}`);
    sheet.getCell(row, 1).value = title;
    sheet.getCell(row, 10).value = formula
      ? { formula, result: amount }
      : amount;
    sheet.getCell(row, 10).numFmt = moneyFormat(model.currency);
  };
  summary(layout.freightRow, styles.freight, titles.freight, freight);
  summary(
    layout.totalAmountRow,
    styles.total,
    titles.total,
    total,
    `ROUND(J${layout.summaryStart}+J${layout.freightRow}${adjustmentTerm},2)`,
  );
  summary(
    layout.depositRow,
    styles.deposit,
    titles.deposit,
    amounts.get("deposit") || 0,
    `ROUND(J${layout.totalAmountRow}*${model.depositPercent}%,2)`,
  );
  summary(
    layout.balanceRow,
    styles.balance,
    titles.balance,
    amounts.get("balance") || 0,
    `ROUND(J${layout.totalAmountRow}-J${layout.depositRow},2)`,
  );
  if (model.terms.length) {
    applyStyle(sheet, layout.termsTitleRow, styles.termsTitle);
    sheet.mergeCells(`A${layout.termsTitleRow}:J${layout.termsTitleRow}`);
    sheet.getCell(layout.termsTitleRow, 1).value = titles.terms;
  }
  const keys = [
    "payment",
    "bank_charges",
    "cancellation_deposit",
    "quality_claim",
    "force_majeure",
    "dispute_settlement",
    "delivery_lead_time",
    "packaging",
  ];
  model.terms.forEach((term, i) => {
    const row = layout.termRows[i];
    applyStyle(sheet, row, styles.term);
    sheet.mergeCells(`B${row}:C${row}`);
    sheet.mergeCells(`D${row}:J${row}`);
    sheet.getCell(row, 1).value = keys.indexOf(term.key) + 1;
    sheet.getCell(row, 2).value = titles.labels[keys.indexOf(term.key)];
    sheet.getCell(row, 4).value = term.text;
  });
  sheet.pageSetup.printArea = `A1:J${lastDynamicRow}`;
  configureDocumentPrint(sheet, PRODUCT_START - 1);
  return preserveTemplatePackage(
    template,
    await workbook.xlsx.writeBuffer(),
    productImages,
    "document",
  );
}
