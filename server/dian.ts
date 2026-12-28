import { Readable } from "node:stream";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { dianIndex, dianFile, type Directory } from "../shared/tradeSources.js";
import { download } from "./sunatWeek.js";

const months =
  "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(
    " ",
  );
const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f*]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
export function latestYear(html: string) {
  const years: string[] = [];
  for (const m of html.matchAll(
    /href\s*=\s*["']([^"']*Directorio-Importadores-(20\d\d)\.zip)["']/gi,
  )) {
    if (new URL(m[1], dianIndex).href === dianFile(m[2])) years.push(m[2]);
  }
  if (!years.length) throw Error("No DIAN directory");
  return years.sort().reverse()[0];
}
export async function parseDirectory(
  data: Buffer,
  year: string,
  hs: string,
  nit: string,
): Promise<Directory> {
  if (
    !dianFile(year) ||
    !/^\d{10}$/.test(hs) ||
    (nit && !/^\d{5,12}$/.test(nit))
  )
    throw Error("Invalid query");
  const zip = await JSZip.loadAsync(data, { checkCRC32: true });
  const files = zip.file(/import.*\.xlsx$/i);
  if (files.length !== 1) throw Error("Invalid DIAN archive");
  const workbook = new ExcelJS.stream.xlsx.WorkbookReader(
    Readable.from([await files[0].async("nodebuffer")]),
    {
      worksheets: "emit",
      sharedStrings: "cache",
      styles: "ignore",
      hyperlinks: "ignore",
    },
  );
  let month = 0,
    id = -1,
    nameCol = -1,
    base = -1,
    scanned = 0;
  const companies: Directory["companies"] = [],
    seen = new Set<string>();
  for await (const sheet of workbook) {
    for await (const row of sheet) {
      if (base < 0) {
        if (row.number > 30) throw Error("No DIAN header");
        const labels: string[] = [];
        row.eachCell((c, i) => {
          labels[i] = normalize(c.text);
        });
        const title = labels.join(" ");
        const m = title.match(/ano (20\d{2})/);
        if (m && m[1] === year) {
          month = title.includes("acumulado")
            ? months.indexOf(
                title.match(/acumulado al mes de (\w+)/)?.[1] ?? "",
              ) + 1
            : 12;
        }
        if (labels.includes("n.i.t.")) {
          id = labels.indexOf("n.i.t.");
          nameCol = labels.indexOf("razon social importador");
          base = labels.indexOf("principales subpartidas importadas");
          if (!month || nameCol < 1 || base < 1)
            throw Error("Invalid DIAN schema");
        }
        continue;
      }
      const identifier = row.getCell(id).text.trim();
      if (!/^\d+$/.test(identifier)) continue;
      const name = row.getCell(nameCol).text.trim();
      if (!name || /persona natural|anonim|no disponible/.test(normalize(name)))
        continue;
      scanned++;
      if (nit && nit !== identifier) continue;
      const codes = Array.from({ length: 5 }, (_, i) =>
        row
          .getCell(base + i)
          .text.trim()
          .replace(/[. ]/g, ""),
      )
        .filter((x) => /^\d{1,10}$/.test(x))
        .map((x) => x.padStart(10, "0"));
      if (!codes.includes(hs) || seen.has(identifier)) continue;
      seen.add(identifier);
      if (seen.size > 2000) throw new RangeError("Narrow by NIT");
      companies.push({ nit: identifier, name, codes, row: row.number });
    }
    break;
  }
  if (!scanned) throw Error("Empty DIAN directory");
  return { year, month, hs, fetchedAt: new Date().toISOString(), companies };
}
export async function queryDian(hs: string, nit: string) {
  const year = latestYear(
    (await download(dianIndex, 3 * 1024 * 1024)).toString(),
  );
  return parseDirectory(
    await download(dianFile(year), 30 * 1024 * 1024),
    year,
    hs,
    nit,
  );
}
