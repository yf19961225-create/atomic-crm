import { createHash } from "node:crypto";
import { download } from "./sunatWeek.js";
import { mxSnapshot } from "./mxSnapshot.js";
import {
  caPortal,
  satPdf,
  centres,
  terms,
  canon,
  osmCredit,
  type Candidate,
  type Research,
} from "../shared/publicResearch.js";
import { publicLink } from "../shared/tradeSources.js";
import { wydPayload } from "./wydPayload.js";
const now = () => new Date().toISOString();
const clean = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(?:39|x27);/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();
const digest = (s: Buffer | string) => createHash("sha256").update(s).digest();
export async function uk(
  hs: string,
  month: string,
  page: number,
): Promise<Research> {
  if (
    !/^\d{6}$/.test(hs) ||
    !/^20\d\d(0[1-9]|1[0-2])$/.test(month) ||
    ![1, 2, 3].includes(page)
  )
    throw new RangeError();
  const params = new URLSearchParams({
    $filter:
      "(Commodity/Hs6Code eq '" +
      hs +
      "') and MonthId ge " +
      month +
      " and MonthId le " +
      month,
    $expand: "Trader,Commodity",
    $top: "100",
  });
  if (page > 1) params.set("$skip", String(100 * (page - 1)));
  const source = "https://api.uktradeinfo.com/Import?" + params;
  const { value } = JSON.parse((await download(source, 3000000)).toString());
  if (!Array.isArray(value)) throw Error();
  const time = now(),
    period = month.slice(0, 4) + " 年 " + month.slice(4) + " 月";
  const found = new Map<string, Candidate>();
  for (const [n, v] of value.entries()) {
    if (
      String(v.MonthId) !== month ||
      v.Commodity?.Hs6Code !== hs ||
      !v.TraderId
    )
      throw Error();
    const name = v.Trader?.CompanyName?.trim(),
      id = "GB:" + v.TraderId;
    if (!name || found.has(id)) continue;
    found.set(id, {
      id,
      name,
      country: "英国",
      city: "",
      website: "",
      finding: {
        kind: "gb",
        url: source,
        period,
        label: "HS " + hs,
        detail:
          "英国海关月度记录 · 第 " +
          page +
          " 页第 " +
          (n + 1) +
          " 条 · Trader " +
          v.TraderId +
          " · " +
          v.Commodity.Cn8Code +
          " " +
          (v.Commodity.Hs6Description ?? ""),
        observed: time,
      },
    });
  }
  return {
    kind: "gb",
    title: period + " · HS " + hs + " · 第 " + page + " 页",
    time,
    source,
    note:
      "按企业及月份统计，不能推断逐票数量和原产国。" +
      (value.length === 100
        ? "本页满 100 条，可按页查询，最多 3 页。"
        : "未命中可能是该月尚未公布。"),
    rows: [...found.values()],
  };
}
export async function canada(hs: string): Promise<Research> {
  if (!/^\d{6}$/.test(hs)) throw new RangeError();
  const source = caPortal + hs + "&lang=eng&wbdisable=true";
  const html = (await download(source, 5000000)).toString();
  const year = html.match(/<span>in (20\d\d)<\/span>/i)?.[1];
  const table = html
    .split("Company name (alphabetical order)")[1]
    ?.split("</tbody>")[0];
  if (!html.includes(hs + " - ") || !year || !table?.includes("Postal code"))
    throw Error();
  const time = now(),
    found = new Map<string, Candidate>();
  for (const m of table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const [name, city, province, zip] = Array.from(
      m[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi),
      (x) => clean(x[1]),
    );
    if (!name || !city) continue;
    const id =
      "CA:" + digest([name, city, zip].join("|")).toString("hex").slice(0, 24);
    found.set(id, {
      id,
      name,
      city,
      country: "加拿大",
      website: "",
      finding: {
        kind: "ca",
        url: source,
        period: year + " 年",
        label: "HS " + hs,
        detail:
          "年度主要进口商 · " +
          [city, province, zip].filter(Boolean).join(" · ") +
          "。公司名与地区仅供核对身份。",
        observed: time,
      },
    });
  }
  if (!found.size) throw Error();
  return {
    kind: "ca",
    title: year + " 年 · HS " + hs,
    time,
    source,
    note: "仅覆盖年度主要进口商，未公布逐票记录或单家企业采购金额。",
    rows: [...found.values()],
  };
}
export async function mexico(rfc: string): Promise<Research> {
  if (!/^[A-ZÑ&]{3}\d{6}[A-Z0-9]{3}$/.test(rfc)) throw new RangeError();
  const pdf = await download(satPdf, 25000000);
  if (!mxSnapshot.hash || !pdf.subarray(0, 5).equals(Buffer.from("%PDF-")))
    throw Error();
  const current = digest(pdf).toString("hex") === mxSnapshot.hash;
  const buf = Buffer.from(mxSnapshot.index, "base64"),
    key = digest(rfc).subarray(0, 12);
  let page = 0;
  for (let n = 0; n + 14 <= buf.length; n += 14)
    if (key.equals(buf.subarray(n, n + 12))) {
      page = buf.readUInt16BE(n + 12);
      break;
    }
  return {
    kind: "mx",
    title:
      rfc +
      " · " +
      (current
        ? page
          ? "已查到企业进口登记"
          : "本期索引未匹配"
        : "名录已更新，需核对原文"),
    time: now(),
    source: satPdf + (current && page ? "#page=" + page : ""),
    rows: [],
    note:
      (current
        ? "SAT 截至 2026-11-30 的企业登记" +
          (page ? " · 原表第 " + page + " 页。" : "。未匹配不能证明没有登记。")
        : "本地索引与最新官方文件不符，已停止使用旧结论。") +
      "登记仅表示具备进口资格，不能证明进口过具体产品。",
  };
}
const maps = new Map<string, Research>();
let running = false,
  nextMap = 0;
export async function nearby(place: string): Promise<Research> {
  const centre = centres.find((c) => String(c[2]) === place);
  if (!centre) throw new RangeError();
  const [country, city, , lat, lon] = centre;
  const cached = maps.get(place);
  if (cached && Date.now() - Date.parse(cached.time) < 3600000) return cached;
  if (running || Date.now() < nextMap) throw Error("地图服务繁忙");
  running = true;
  try {
    const query =
      '[out:json][timeout:18];nwr["name"]["shop"~"^(beauty|cosmetics)$"](around:3500,' +
      lat +
      "," +
      lon +
      ");out tags center 80;";
    const raw = await download(
      "https://overpass-api.de/api/interpreter",
      8 * 1024 * 1024,
      { body: new URLSearchParams({ data: query }), timeout: 26000 },
    );
    const { elements, remark, osm3s } = JSON.parse(raw.toString());
    if (remark || !Array.isArray(elements) || !osm3s?.timestamp_osm_base)
      throw Error();
    const time = now(),
      seen = new Set<string>(),
      rows: Candidate[] = [];
    for (const x of elements) {
      if (
        !["node", "way", "relation"].includes(x.type) ||
        !Number.isSafeInteger(x.id) ||
        !x.tags?.name
      )
        continue;
      const website = publicLink(
        x.tags.website || x.tags["contact:website"] || "",
      );
      const name = x.tags.name.trim(),
        key = canon(name);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      rows.push({
        id: "OSM:" + x.type + ":" + x.id,
        name,
        country,
        city,
        website,
        finding: {
          kind: "map",
          label: x.tags.shop === "cosmetics" ? "化妆品店" : "美容店",
          period: osm3s.timestamp_osm_base.slice(0, 10),
          observed: time,
          url: "https://www.openstreetmap.org/" + x.type + "/" + x.id,
          detail:
            "地图标签 · " +
            x.tags.shop +
            " · " +
            (x.tags.beauty ?? "") +
            " " +
            (x.tags["addr:street"] ?? "") +
            "。网站及经营范围待核实。",
        },
      });
    }
    const report: Research = {
      kind: "map",
      source: osmCredit,
      title: city + " · 市中心附近 3.5 公里",
      note: "最多 80 个地图点，同名门店合并。仅作商家线索，经营状态及进口能力待核实。同一城市缓存 1 小时。",
      rows,
      time,
    };
    maps.set(place, report);
    return report;
  } finally {
    running = false;
    nextMap = Date.now() + 2000;
  }
}
// Only selected public business pages. Search words and CRM credentials never leave the app.
export const webSites = [
  {
    id: "WEB:organicnails.com",
    country: "墨西哥",
    name: "Organic Nails",
    website: "https://organicnails.com/producto/color-gel-018-midnight-fiusha",
  },
  {
    id: "WEB:masglo.com",
    country: "哥伦比亚",
    name: "Masglo Colombia",
    website:
      "https://www.masglo.com/collections/esmaltes-semipermanentes-para-unas",
  },
  {
    id: "WEB:aruma.pe",
    country: "秘鲁",
    name: "Aruma",
    website: "https://www.aruma.pe/esmalte-solidaria-135ml-masglo/p",
  },
];
export const hosts = new Set(
  "cherimoya.pe acrylove.pe chicsfashion.com.co pinkmask.pe mcnails.pe mayoristaseducete.cl laiexclusive.us quorproducts.com roniki.com.co canmcolombiasas.com www.lansstudios.com nashprofesional.com www.dipaso.com.ec www.pichara.pe www.sallybeauty.cl leyli.pe masglo.pe".split(
    " ",
  ),
);
const webCache = new Map<string, { at: number; text: string }>();
async function readSite(url: string) {
  const hit = webCache.get(url);
  if (hit && Date.now() - hit.at < 900000) return hit;
  const page = (await download(url, 7500000, { timeout: 9500 })).toString();
  const text = clean(
    page.replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, " "),
  ).slice(0, 150000);
  if (
    text.length < 60 ||
    /captcha challenge|verify you are human|just a moment/i.test(text)
  )
    throw Error();
  const entry = { at: Date.now(), text };
  webCache.set(url, entry);
  return entry;
}
export async function websites(
  country: string,
  keyword: string,
): Promise<Research> {
  if (
    !["秘鲁", "哥伦比亚", "智利", "墨西哥", "厄瓜多尔"].includes(country) ||
    !keyword.trim() ||
    keyword.length > 55
  )
    throw new RangeError();
  const local: typeof webSites = JSON.parse(wydPayload);
  const list = [
    ...webSites,
    ...local.filter((a) => {
      const url = publicLink(a.website);
      return url.startsWith("https://") && hosts.has(new URL(url).host);
    }),
  ].filter((x) => x.country === country);
  const wanted = terms(keyword.trim());
  let failures = 0;
  const rows: Candidate[] = [];
  async function check({ id, name, website }: (typeof webSites)[number]) {
    try {
      const { text, at } = await readSite(website);
      const hay = canon(text),
        matched = wanted.find((t) => hay.includes(t)),
        pos = matched ? hay.indexOf(matched) : 0;
      if (
        !matched &&
        !canon(name + " " + new URL(website).hostname).includes(canon(keyword))
      )
        return;
      const observed = new Date(at).toISOString();
      rows.push({
        id,
        name,
        city: "",
        country,
        website,
        finding: {
          kind: "web",
          label: matched ? "网页命中 · " + matched : "公司名称或域名匹配",
          period: observed.slice(0, 10),
          observed,
          url: website,
          detail: text.slice(Math.max(0, pos - 40), pos + 105),
        },
      });
    } catch {
      failures++;
    }
  }
  for (let n = 0; n < list.length; n += 3)
    await Promise.all(list.slice(n, n + 3).map(check));
  if (list.length === failures) throw Error();
  return {
    kind: "web",
    title: country + " · " + keyword,
    source: "",
    time: now(),
    note:
      "精选官网及 WYD 已知网页，非全网。成功读取 " +
      (list.length - failures) +
      " 个，" +
      failures +
      " 个未能读取。网页缓存 15 分钟，命中不代表有进口记录。",
    rows: rows.sort((a, b) => a.name.localeCompare(b.name)),
  };
}
export async function research(params: URLSearchParams) {
  const hs = params.get("hs") ?? "";
  switch (params.get("research")) {
    case "gb":
      return uk(hs, params.get("month") ?? "", Number(params.get("page")));
    case "ca":
      return canada(hs);
    case "mx":
      return mexico(params.get("rfc") ?? "");
    case "map":
      return nearby(params.get("place") ?? "");
    case "web":
      return websites(params.get("country") ?? "", params.get("keyword") ?? "");
    default:
      throw new RangeError();
  }
}
