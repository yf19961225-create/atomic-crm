// City centres from GeoNames cities15000, CC BY 4.0. Nearby searches are not city boundaries.
export const centres: [string, string, number, number, number][] = [
  ["秘鲁", "利马", 3936456, -12.04318, -77.02824],
  ["墨西哥", "墨西哥城", 3530597, 19.42847, -99.12766],
  ["墨西哥", "蒙特雷", 3995465, 25.68435, -100.31721],
  ["墨西哥", "瓜达拉哈拉", 4005539, 20.67738, -103.34749],
  ["哥伦比亚", "波哥大", 3688689, 4.60971, -74.08175],
  ["哥伦比亚", "麦德林", 3674962, 6.245, -75.57151],
  ["智利", "圣地亚哥", 3871336, -33.45694, -70.64827],
  ["厄瓜多尔", "基多", 3652462, -0.22985, -78.52495],
  ["阿根廷", "布宜诺斯艾利斯", 3435910, -34.61315, -58.37723],
  ["巴西", "圣保罗", 3448439, -23.5475, -46.63611],
  ["英国", "伦敦", 2643743, 51.50853, -0.12574],
  ["加拿大", "多伦多", 6167865, 43.65333, -79.38389],
];
export const sources = {
  gb: "英国 · HMRC 月度进口商",
  ca: "加拿大 · ISED 年度主要进口商",
  mx: "墨西哥 · SAT 进口登记核验",
  map: "免费地图",
  web: "企业官网",
};
export type Kind = keyof typeof sources;
export type Finding = {
  kind: Kind;
  url: string;
  period: string;
  label: string;
  detail: string;
  observed: string;
};
export type Candidate = {
  id: string;
  name: string;
  city: string;
  country: string;
  website: string;
  finding: Finding;
};
export type Research = {
  kind: Kind;
  title: string;
  note: string;
  source: string;
  time: string;
  rows: Candidate[];
};
export const satPdf =
  "https://www.sat.gob.mx/minisitio/PadronImportadoresExportadores/documentos/Pad_Imp.pdf";
export const caPortal =
  "https://ised-isde.canada.ca/app/ixb/cid-bdic/productReport.html?hsCode=";
export const osmCredit = "https://www.openstreetmap.org/copyright";
export const canon = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
export function terms(raw: string) {
  const words: Record<string, string[]> = {
    美甲: ["nail", "uña", "manicur", "esmalte", "gel"],
    美甲灯: ["lampara", "uv led", "nail lamp"],
    打磨机: ["torno", "pulidor", "drill"],
    甲油胶: [
      "semipermanente",
      "gel polish",
      "gel color",
      "color gel",
      "esmalte gel",
    ],
    指甲油: ["esmalte", "polish"],
    批发: ["mayorista", "mayoreo", "wholesale"],
  };
  return (words[raw] ?? [raw]).map(canon);
}
