import { documentFont } from "./documentFonts";
import ExcelJS from "exceljs";
import fontkit from "@pdf-lib/fontkit";
import chineseUrl from "@/assets/fonts/Orders.ttf?url";
import {
  PDFDocument,
  PageSizes,
  StandardFonts,
  rgb,
  pushGraphicsState,
  popGraphicsState,
  clip,
  endPath,
  rectangle,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from "pdf-lib";
import type { OrderXlsxToPdfConverter } from "./orderPdfConversion";

const margin = 18;

const rule = rgb(0.12, 0.12, 0.12);
const headerBlue = rgb(0.86, 0.91, 0.97);
const money = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function display(cell: ExcelJS.Cell) {
  const value = cell.formula ? cell.result : cell.value;
  if (typeof value !== "number") return cell.text.trim();
  const currency = cell.numFmt?.match(/[¥$]/)?.[0];
  if (currency) return currency + money.format(value);
  const decimals = cell.numFmt?.match(/^0\.(0+)$/)?.[1].length;
  return decimals ? value.toFixed(decimals) : String(value);
}

function wrap(text: string, font: PDFFont, size: number, max: number) {
  const fits = (line: string) => font.widthOfTextAtSize(line, size) <= max;
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const token of paragraph.match(/[\x21-\x7e]+|\s+|[^\p{ASCII}]/gu) ??
      []) {
      if (line && !fits(line + token)) {
        lines.push(line.trimEnd());
        line = "";
      }
      if (!line && !token.trim()) continue;
      if (fits(token)) line += token;
      else
        for (const ch of token) {
          if (line && !fits(line + ch)) {
            lines.push(line);
            line = "";
          }
          line += ch;
        }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

type Box = {
  x: number;
  w: number;
  lines: string[];
  font: PDFFont;
  size: number;
  align?: string;
};
type PrintRow = { index: number; height: number; boxes: Box[]; blue: boolean };

export type DocumentKind = "order" | "pi" | "production" | "packing" | "quote";
export const orderXlsxToPdf: OrderXlsxToPdfConverter = (bytes) =>
  documentXlsxToPdf(bytes, "order");

// Use only the final print area and cached values of the same workbook as XLSX.
export async function documentXlsxToPdf(
  bytes: ArrayBuffer,
  kind: DocumentKind,
) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes);
  const sheet = book.worksheets[0];
  const area = sheet?.pageSetup.printArea
    ?.replaceAll("$", "")
    .match(/^A1:([A-P])(\d+)$/);
  const last = Number(area?.[2]);
  if (!area || !last) throw new Error("无法识别单据打印区域，请重新导出。");
  const columns = area[1].charCodeAt(0) - 64;
  const production = kind === "production";
  const head = production ? 3 : kind === "order" ? 9 : 8;
  const pageSize: [number, number] =
    kind === "packing" ? [PageSizes.A4[1], PageSizes.A4[0]] : PageSizes.A4;
  const [width, height] = pageSize;
  const tableWidth = width - 2 * margin;
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const chinese = await pdf.embedFont(await documentFont(chineseUrl), {
    subset: true,
  });
  const bold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const roman = await pdf.embedFont(StandardFonts.TimesRoman);
  const latinSet = new Set(roman.getCharacterSet());
  const cjkSet = new Set(chinese.getCharacterSet());
  const supported = (t: string, set: Set<number>) =>
    Array.from(t).every((ch) => ch === "\n" || set.has(ch.codePointAt(0)!));
  let extended: PDFFont | undefined;
  let extendedChars: Set<number> | undefined;
  const widths = Array.from(
    { length: columns },
    (_, i) => sheet.getColumn(i + 1).width ?? 8.43,
  );
  const scale = tableWidth / (widths.reduce((a, b) => a + b, 0) * 5.25);
  const x = [margin];
  for (const col of widths) x.push(x[x.length - 1] + col * 5.25 * scale);
  const rows: PrintRow[] = [];
  let summary = kind === "packing" ? last - 2 : 0;
  for (let i = 1; i <= last; i++) {
    const row = sheet.getRow(i);
    if (row.getCell(6).formula?.startsWith("SUM(")) summary = i;
    const blue =
      i === head ||
      i === (production ? 1 : 2) ||
      (i > head && row.getCell(columns).master === row.getCell(1));
    const header = i === 1 && !production;
    const boxes: Box[] = [];
    let h = (row.height ?? 15) * scale;
    for (let col = 1; col <= columns; ) {
      const cell = row.getCell(col);
      let end = col;
      while (end < columns && row.getCell(end + 1).master === cell) end++;
      let text = display(cell).replace(/\r\n?/g, "\n").replace(/\t/g, "  ");
      const title = header && col === 1;
      if (header && col === columns - 1 && end === columns - 1) {
        // The short-number layout stores labels and values in adjacent cells.
        const values = row.getCell(columns).text.split("\n");
        text = text
          .split("\n")
          .map((label, j) => label + " " + (values[j] ?? ""))
          .join("\n");
        end = columns;
      }
      const left = title
        ? margin + tableWidth * 0.27
        : header && col === columns - 1
          ? margin + tableWidth * 0.73
          : x[col - 1];
      const w = title ? tableWidth * 0.46 : x[end] - left;
      const max = w - (col === 1 && i >= head && end === 1 ? 2 : 6);
      let font = cell.font?.bold ? bold : roman;
      if (!supported(text, latinSet)) {
        font = chinese;
        if (!supported(text, cjkSet)) {
          // Keep uncommon CJK, Cyrillic and accented names when the compact subset misses a glyph.
          if (!extended) {
            const url = (await import("@/assets/fonts/OrdersExtended.ttf?url"))
              .default;
            extended = await pdf.embedFont(await documentFont(url), {
              subset: true,
            });
          }
          font = extended;
          const chars = (extendedChars ??= new Set(font.getCharacterSet()));
          if (!supported(text, chars)) text = text.normalize("NFKC");
          if (!supported(text, chars))
            throw new Error(
              "单据包含 PDF 字体不支持的字符，请导出 XLSX 核对。",
            );
        }
      }
      let size = Math.max(6.4, (cell.font?.size ?? 16) * scale);
      if (header && !title) size = 8.2;
      if (
        i === 1 ||
        col === 2 ||
        (col === 1 && i > head && end === 1) ||
        (col >= 6 && i > head && end === col) ||
        blue
      ) {
        const longest = Math.max(
          ...text.split("\n").map((s) => font.widthOfTextAtSize(s, 1)),
        );
        if (longest > 0)
          size = Math.min(size, Math.max(5.5, (max - 0.5) / longest));
      }
      const lines = wrap(text, font, size, max);
      h = Math.max(h, lines.length * size * 1.24 + 5);
      boxes.push({
        x: left,
        w,
        lines,
        font,
        size,
        align: title ? "center" : cell.alignment?.horizontal,
      });
      col = end + 1;
    }
    rows.push({ index: i, height: h, boxes, blue });
  }

  const pictures = new Map<number, { col: number; img: PDFImage }[]>();
  const embedded = new Map<number, PDFImage>();
  for (const { imageId, range } of sheet.getImages()) {
    const id = Number(imageId);
    let picture = embedded.get(id);
    if (!picture) {
      const image = book.getImage(id);
      if (!image.buffer) throw new Error("单据图片读取失败，请重新导出。");
      const data = new Uint8Array(image.buffer);
      picture =
        image.extension === "png"
          ? await pdf.embedPng(data)
          : await pdf.embedJpg(data);
      embedded.set(id, picture);
    }
    const row = range.tl.nativeRow + 1;
    const images = pictures.get(row) ?? [];
    images.push({ img: picture, col: range.tl.nativeCol });
    pictures.set(row, images);
  }
  let page: PDFPage = pdf.addPage(pageSize);
  let top = height - margin;
  function paint(row: PrintRow) {
    const y = top - row.height;
    const header = row.index === 1 && !production;
    if (row.blue)
      page.drawRectangle({
        x: margin,
        y,
        width: tableWidth,
        height: row.height,
        color: headerBlue,
      });
    for (const box of row.boxes) {
      const { x: left, w, font, size, lines, align } = box;
      if (!header || left === margin)
        page.drawLine({
          start: { x: left, y },
          end: { x: left, y: top },
          thickness: 0.5,
          color: rule,
        });
      const firstY =
        y + (row.height + (lines.length - 1) * size * 1.24) / 2 - size * 0.33;
      lines.forEach((line, k) => {
        if (!line) return;
        const slack = w - font.widthOfTextAtSize(line, size);
        const dx =
          align === "right" ? slack - 3 : align === "center" ? slack / 2 : 3;
        page.drawText(line, {
          x: left + dx,
          y: firstY - k * size * 1.24,
          size,
          font,
        });
      });
    }
    for (const { img, col } of pictures.get(row.index) ?? []) {
      const cell = sheet.getCell(row.index, col + 1).master;
      let end = col + 1;
      while (end < columns && sheet.getCell(row.index, end + 1).master === cell)
        end++;
      const [left, w] = header
        ? [margin + 6, tableWidth * 0.16]
        : [x[col], x[end] - x[col]];
      // The template crops the logo's transparent top and bottom margins.
      const cropTop = header ? 0.32945 : 0;
      const cropBottom = header ? 0.40175 : 0;
      const fit = img.scaleToFit(
        w - 6,
        (row.height - 6) / (1 - cropTop - cropBottom),
      );
      page.pushOperators(
        pushGraphicsState(),
        rectangle(left, y + 1, w, row.height - 2),
        clip(),
        endPath(),
      );
      page.drawImage(img, {
        x: left + (w - fit.width) / 2,
        y: y + (row.height - fit.height * (1 + cropBottom - cropTop)) / 2,
        ...fit,
      });
      page.pushOperators(popGraphicsState());
    }
    for (const edge of [margin, width - margin])
      page.drawLine({
        start: { x: edge, y },
        end: { x: edge, y: top },
        thickness: 0.5,
        color: rule,
      });
    for (const edge of [top, y])
      page.drawLine({
        start: { x: margin, y: edge },
        end: { x: width - margin, y: edge },
        thickness: 0.5,
        color: rule,
      });
    top = y;
  }
  for (const row of rows) {
    // Keep totals with the last item and section headings with their content.
    const section = row.blue && row.index > head;
    const keepRows = production ? 3 : kind === "packing" ? 4 : 6;
    const count =
      row.index === summary - 1
        ? keepRows
        : section && kind === "pi" && row.index === last - 6
          ? 7
          : row.index === head || section
            ? 2
            : 1;
    const block = rows
      .slice(row.index - 1, row.index - 1 + count)
      .reduce((sum, r) => sum + r.height, 0);
    const available =
      height - 2 * margin - (row.index > head ? rows[head - 1].height : 0);
    const required = block <= available ? block : row.height;
    if (top - required < margin && top < height - margin) {
      page = pdf.addPage(pageSize);
      top = height - margin;
      if (row.index > head) paint(rows[head - 1]);
    }
    if (top - row.height < margin)
      throw new Error("单行文字超过 PDF 页高，请缩短内容或导出 XLSX。");
    paint(row);
  }
  const pages = pdf.getPages();
  if (pages.length > 1)
    pages.forEach((p, i) =>
      p.drawText(`${i + 1} / ${pages.length}`, {
        x: width / 2 - 8,
        y: 6,
        size: 7,
        font: roman,
      }),
    );
  return (await pdf.save()).slice().buffer;
}
