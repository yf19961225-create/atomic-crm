export const sunatRoot = "http://www.aduanet.gob.pe/aduanas/informae/";
export const sunatIndex = sunatRoot + "presentacion_bases_web.htm";
export function sunatFile(file: string) {
  if (!/^ma\d{8}\.zip$/i.test(file)) return "";
  return sunatRoot + file;
}
export function publicLink(value: string) {
  try {
    const url = new URL(value);
    if (
      (url.protocol === "https:" || url.protocol === "http:") &&
      !url.username &&
      !url.password
    )
      return url.href;
  } catch {
    /* no clickable link for invalid source text */
  }
  return "";
}
export type GoodsLine = {
  date: string;
  key: string;
  origin: string;
  description: string;
  file: string;
  row: number;
};
export type Importer = { ruc: string; name: string; lines: GoodsLine[] };
export type Week = {
  file: string;
  from: string;
  to: string;
  hs: string;
  fetchedAt: string;
  companies: Importer[];
};
export const dianIndex =
  "https://www.dian.gov.co/dian/cifras/Paginas/Directorio-de-Importadores-Exportadores.aspx";
export const dianFile = (year: string) =>
  /^20\d{2}$/.test(year)
    ? "https://www.dian.gov.co/dian/cifras/DirectorioImpExpNvo/Directorio-Importadores-" +
      year +
      ".zip"
    : "";
export type Directory = {
  year: string;
  month: number;
  hs: string;
  fetchedAt: string;
  companies: { nit: string; name: string; codes: string[]; row: number }[];
};
export type TradeReport = Week | Directory;
