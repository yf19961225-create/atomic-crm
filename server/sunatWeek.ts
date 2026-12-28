import { PassThrough } from "node:stream";
import { crc32 } from "node:zlib";
import JSZip from "jszip";
import {
  sunatIndex,
  sunatFile,
  type Importer,
  type Week,
} from "../shared/tradeSources.js";

const day = 86400000;
function period(file: string) {
  const end = Date.UTC(
    2000 + Number(file.slice(8, 10)),
    Number(file.slice(6, 8)) - 1,
    Number(file.slice(4, 6)),
  );
  const start = end - 6 * day;
  if (
    new Date(start).getUTCDate() !== Number(file.slice(2, 4)) ||
    new Date(end).getUTCMonth() + 1 !== Number(file.slice(6, 8))
  )
    throw Error("Invalid week");
  return {
    from: new Date(start).toISOString().slice(0, 10),
    to: new Date(end).toISOString().slice(0, 10),
  };
}
export function newestFile(html: string) {
  const files = new Set<string>();
  for (const match of html
    .split("\\")
    .join("/")
    .matchAll(/href\s*=\s*["']([^"']+)["']/gi)) {
    const name = match[1].split("/").pop()!;
    if (
      sunatFile(name) &&
      new URL(match[1], sunatIndex).href === sunatFile(name)
    )
      files.add(name);
  }
  const newest = Array.from(files).sort((a, b) =>
    period(b).to.localeCompare(period(a).to),
  )[0];
  if (!newest) throw Error("Official directory unavailable");
  return newest;
}
export async function download(
  url: string,
  limit: number,
  options: { body?: URLSearchParams; timeout?: number } = {},
) {
  const response = await fetch(url, {
    redirect: "error",
    cache: "no-store",
    method: options.body ? "POST" : "GET",
    body: options.body,
    signal: AbortSignal.timeout(options.timeout ?? 60000),
    headers: { "User-Agent": "ROMIKU/1.0 (https://crm2.romiku.com)" },
  });
  const expected = Number(response.headers.get("content-length"));
  if (response.status !== 200 || !response.body || expected > limit)
    throw Error("SUNAT unavailable");
  const reader = response.body.getReader();
  let size = 0;
  const parts: Buffer[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw Error("Oversize file");
    }
    parts.push(Buffer.from(value));
  }
  if (
    !response.headers.get("content-encoding") &&
    expected &&
    size !== expected
  )
    throw Error("Incomplete file");
  return Buffer.concat(parts, size);
}
// SUNAT A-table numbering date, company RUC (type 4) and declaration line fields.
export async function parseWeek(
  bytes: Buffer,
  file: string,
  hs: string,
  ruc: string,
): Promise<Week> {
  if (
    !sunatFile(file) ||
    !/^\d{10}$/.test(hs) ||
    (ruc && !/^20\d{9}$/.test(ruc))
  )
    throw Error("Invalid query");
  const { from, to } = period(file);
  const zip = await JSZip.loadAsync(bytes);
  const tables = zip.file(/\.dbf$/i);
  if (tables.length !== 1) throw Error("Expected a single DBF");
  const table = tables[0];
  // JSZip's stream API does not expose the central-directory CRC. Read it from the ZIP directory.
  const footer = bytes.lastIndexOf(Buffer.from([80, 75, 5, 6]));
  if (footer < 0 || bytes.readUInt16LE(footer + 10) !== 1)
    throw Error("Invalid ZIP directory");
  const central = bytes.readUInt32LE(footer + 16);
  if (bytes.readUInt32LE(central) !== 0x02014b50)
    throw Error("Invalid ZIP entry");
  const expected = bytes.readUInt32LE(central + 16),
    size = bytes.readUInt32LE(central + 24);
  if (!size || size > 600 * 1024 * 1024) throw Error("Invalid DBF size");
  const decoder = new TextDecoder("windows-1252");
  const fields = new Map<string, [number, number]>();
  const companies = new Map<string, Importer>(),
    seen = new Set<string>();
  let buffer: Buffer = Buffer.alloc(0),
    pos = 0,
    total = 0,
    crc = 0,
    count = 0,
    read = 0,
    len = 0;
  const field = (name: string) => {
    const [offset, width] = fields.get(name)!;
    return decoder
      .decode(buffer.subarray(pos + offset, pos + offset + width))
      .trim();
  };
  const keys = ["CODI_ADUAN", "ANO_PRESE", "NUME_CORRE", "NUME_SERIE"];
  const desc = [
    "DESC_COMER",
    "DESC_MATCO",
    "DESC_USOAP",
    "DESC_FOPRE",
    "DESC_OTROS",
  ];
  const first = from.split("-").join(""),
    last = to.split("-").join("");
  const dbf = new PassThrough();
  const stream = table.nodeStream("nodebuffer");
  stream.on("error", (e) => dbf.destroy(e));
  stream.pipe(dbf);
  for await (const part of dbf) {
    const chunk = Buffer.from(part);
    total += chunk.length;
    if (total > size) throw Error("Expanded file exceeds declaration");
    crc = crc32(chunk, crc);
    buffer =
      pos === buffer.length
        ? chunk
        : Buffer.concat([buffer.subarray(pos), chunk]);
    pos = 0;
    if (!len) {
      if (buffer.length < 32) continue;
      const header = buffer.readUInt16LE(8);
      if (header < 33) throw Error("Invalid DBF header");
      if (buffer.length < header) continue;
      count = buffer.readUInt32LE(4);
      len = buffer.readUInt16LE(10);
      if (
        !count ||
        count > 3000000 ||
        len < 1 ||
        len > 20000 ||
        count * len + header > size
      )
        throw Error("Bad DBF dimensions");
      let at = 1;
      for (let n = 32; n + 32 <= header && buffer[n] !== 13; n += 32) {
        const name = buffer.toString("ascii", n, n + 11).split("\0")[0];
        fields.set(name, [at, buffer[n + 16]]);
        at += buffer[n + 16];
      }
      if (
        at !== len ||
        [
          ...keys,
          ...desc,
          "PART_NANDI",
          "FECH_INGSI",
          "TIPO_DOCUM",
          "LIBR_TRIBU",
          "DNOMBRE",
          "PAIS_ORIGE",
        ].some((k) => !fields.has(k))
      )
        throw Error("Unexpected A table");
      pos = header;
    }
    for (; pos + len <= buffer.length && read < count; read++, pos += len) {
      if (
        buffer[pos] === 42 ||
        field("PART_NANDI").replace(/[ .]/g, "").padStart(10, "0") !== hs ||
        field("TIPO_DOCUM") !== "4"
      )
        continue;
      const number = field("LIBR_TRIBU"),
        name = field("DNOMBRE"),
        date = field("FECH_INGSI");
      if (!/^20\d{9}$/.test(number) || !name || (ruc && number !== ruc))
        continue;
      if (!/^\d{8}$/.test(date) || date < first || date > last)
        throw Error("Week mismatch");
      const key = keys.map(field).join(":");
      if (seen.has(key)) continue;
      seen.add(key);
      if (seen.size > 4000) throw new RangeError("Narrow by RUC");
      const company: Importer = companies.get(number) ?? {
        ruc: number,
        name,
        lines: [],
      };
      company.lines.push({
        date: date.slice(0, 4) + "-" + date.slice(4, 6) + "-" + date.slice(6),
        key,
        origin: field("PAIS_ORIGE"),
        description: desc
          .map(field)
          .join(" | ")
          .replace(/^[ |]+|[ |]+$/g, ""),
        file,
        row: read + 1,
      });
      companies.set(number, company);
    }
  }
  if (total !== size || !len || read !== count || crc !== expected)
    throw Error("Invalid DBF or CRC");
  for (const company of companies.values())
    company.lines.sort(
      (a, b) => b.date.localeCompare(a.date) || b.key.localeCompare(a.key),
    );
  return {
    file,
    from,
    to,
    hs,
    fetchedAt: new Date().toISOString(),
    companies: [...companies.values()],
  };
}
let recent: { file: string; at: number; bytes: Promise<Buffer> } | undefined;
export async function querySunat(hs: string, ruc: string) {
  const file = newestFile(
    (await download(sunatIndex, 1024 * 1024)).toString("latin1"),
  );
  if (!recent || recent.file !== file || Date.now() - recent.at > 300000) {
    recent = {
      file,
      at: Date.now(),
      bytes: download(sunatFile(file), 80 * 1024 * 1024),
    };
  }
  try {
    return await parseWeek(await recent.bytes, file, hs, ruc);
  } catch (e) {
    if (!(e instanceof RangeError)) recent = undefined;
    throw e;
  }
}
