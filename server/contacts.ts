import { download } from "./sunatWeek.js";
import { searchContacts } from "./contactDiscovery.js";
import { purchaseRole, companySlug } from "../shared/contactEvidence.js";
import { businessSources, reviews } from "./contactSources.js";
import { hosts, webSites } from "./publicResearch.js";
import { wydPayload } from "./wydPayload.js";
import {
  britishMatch,
  officers,
  parseBusinessPage,
  peruManager,
} from "./contactParsing.js";
import type { Contacts, Channel, Lead } from "../shared/contactEvidence.js";

const house = "https://find-and-update.company-information.service.gov.uk";
const pe = "https://www.datosperu.org";
const read = async (url: string) =>
  (await download(url, 4500000, { timeout: 5100 })).toString();
async function directors(
  id: string,
  out: Contacts,
  identify: (name: string) => void,
) {
  const trader = "https://api.uktradeinfo.com/Trader(" + id + ")";
  const row = JSON.parse(await read(trader));
  if (String(row.TraderId) !== id || !row.CompanyName || !row.PostCode)
    throw Error();
  identify(row.CompanyName);
  out.sites.push(trader);
  const query =
    house + "/search/companies?q=" + encodeURIComponent(row.CompanyName);
  const number = britishMatch(await read(query), row.CompanyName, row.PostCode);
  out.sites.push(query);
  if (!number) {
    out.notice = "未找到公司名与邮编均匹配的唯一登记。";
    return;
  }
  const company = house + "/company/" + number,
    url = company + "/officers";
  const [info, list] = await Promise.all([read(company), read(url)]);
  out.sites.push(company, url);
  if (!/id="company-status">\s*Active\s*</.test(info)) {
    out.notice = "未确认公司仍在营。";
    return;
  }
  out.people.push(...officers(list, row.CompanyName, url, out.at));
  out.notice =
    "已按 HMRC 企业名称和邮编匹配英国公司登记。董事身份不代表采购权限。";
}
type Firm = {
  name: string;
  id: string;
  website: string;
  country: string;
  declared?: string;
  person?: unknown;
  clue?: unknown;
};
function siteFor(id: string, params: URLSearchParams, firm?: Firm) {
  const site = webSites.find((x) => x.id === id);
  if (site) return new URL(site.website).origin + "/";
  if (id.startsWith("OSM:")) {
    // A map pin can only reference a known brand. Never request a map/user-provided URL.
    const brand = webSites.find(
      (x) =>
        x.id === "WEB:" + params.get("brand") &&
        x.country === params.get("market"),
    );
    return brand ? new URL(brand.website).origin + "/" : "";
  }
  if (!firm?.website) return "";
  const url = new URL(firm.website);
  if (
    url.protocol === "https:" &&
    (hosts.has(url.host) || url.host === "www.starbrandsgroup.com")
  )
    return url.origin + "/";
  return "";
}
const unique = (rows: Channel[]) =>
  Array.from(
    new Map(rows.map((x) => [x.value.toLowerCase(), x])).values(),
  ).slice(0, 3);
async function business(
  root: string,
  id: string,
  out: Contacts,
  registration: Promise<Lead | undefined>,
  deep: boolean,
) {
  const source = deep ? businessSources[id] : undefined;
  const page = async (url: string, html?: string) =>
    parseBusinessPage(
      html ?? (await read(url)),
      url,
      out.at,
      reviews[id],
      await registration,
      deep,
    );
  let proof: string | undefined;
  if (source) {
    proof = await read(source.proof);
    const content = proof
      .replace(/<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]{1,4096}>/g, " ");
    if (
      !("-" + companySlug(content) + "-").includes(
        "-" + companySlug(source.marker) + "-",
      )
    ) {
      out.caution = "新找到的网站未匹配企业登记信息，已跳过其联系方式。";
      throw Error();
    }
  }
  const first = await page(root, proof);
  const results = [first];
  out.sites.push(root);
  // Bounded breadth-first walk, only fixed or same-origin contact paths.
  const visited = new Set([root]);
  const queue = [...(source?.pages ?? []), ...first.pages];
  let remaining = deep ? 9 : 3;
  while (queue.length && remaining > 0) {
    const links: string[] = [];
    while (queue.length && links.length < 3 && remaining > 0) {
      const next = queue.shift()!;
      if (visited.has(next) || new URL(next).origin !== new URL(root).origin)
        continue;
      visited.add(next);
      links.push(next);
      remaining--;
    }
    const more = await Promise.allSettled(links.map((x) => page(x)));
    for (const [i, v] of more.entries()) {
      if (v.status === "rejected") {
        out.failed++;
        continue;
      }
      out.sites.push(links[i]);
      results.push(v.value);
      if (deep) queue.push(...v.value.pages);
    }
  }
  out.links = Array.from(
    new Map(results.flatMap((x) => x.links).map((x) => [x.url, x])).values(),
  ).slice(0, 10);
  if (new URL(root).hostname === "cherimoya.pe") {
    out.caution =
      "官网联系页为 Super Star International，档案为 Sol Naciente Internacional。主体关系待核对，不计入已匹配渠道。";
    out.uncertain = unique(results.flatMap((x) => x.whatsapp));
    out.links = [];
    return;
  }
  const all = results.flatMap((x) => x.people);
  // Suppress disputed titles and duplicate routes across official pages.
  for (const lead of all) {
    if (all.some((x) => x.name === lead.name && x.title !== lead.title)) {
      delete lead.second;
      delete lead.checked;
      delete lead.email;
      delete lead.whatsapp;
    }
    if (
      lead.whatsapp &&
      results
        .flatMap((x) => x.whatsapp)
        .filter((c) => c.value === lead.whatsapp).length !== 1
    )
      delete lead.whatsapp;
  }
  out.people.push(...all);
  out.whatsapp = unique(
    results
      .flatMap((x) => x.whatsapp)
      .filter((c) => !all.some((p) => p.whatsapp === c.value)),
  );
  if (out.backup) out.backup = unique(results.flatMap((x) => x.backup));
  if (id.startsWith("OSM:")) out.notice = "地图所列品牌官网，门店归属待核实。";
  else if (root.includes("starbrandsgroup.com"))
    out.notice = "集团官网资料，需另核实当地公司及美甲产品采购权限。";
}
async function registry(id: string, slug: string, out: Contacts) {
  const ruc = id.slice(3),
    url = pe + "/empresa-" + slug + "-" + ruc + ".php";
  const html = await read(url);
  if (!html.includes(ruc)) throw Error();
  out.sites.push(url);
  const [manager] = peruManager(html, ruc, url, out.at);
  if (manager) out.people.push(manager);
  return manager;
}
export async function findContacts(params: URLSearchParams): Promise<Contacts> {
  const id = params.get("people") ?? "",
    slug = params.get("registry") ?? "";
  if (
    !/^(?:GB:\d{1,12}|PE:20\d{9}|(?:CO|CL|EC|MX|AR|BR):[A-Z0-9-]{3,24}|CA:[a-f0-9]{24}|WEB:[a-z0-9.-]{1,60}|OSM:(?:node|way|relation):\d{1,15})$/.test(
      id,
    ) ||
    params.getAll("people").length !== 1 ||
    (slug && !/^[a-z0-9-]{1,80}$/.test(slug))
  )
    throw new RangeError();
  const out: Contacts = {
    people: [],
    whatsapp: [],
    sites: [],
    failed: 0,
    notice: "",
    at: new Date().toISOString(),
  };
  if (params.get("backup") === "1") out.backup = [];
  const firm = (JSON.parse(wydPayload || "[]") as Firm[]).find(
    (x) => x.id === id,
  );
  const deep = params.get("depth") === "deep";
  if (params.has("depth") && !deep && params.get("depth") !== "normal")
    throw new RangeError();
  const site =
    (deep ? businessSources[id]?.proof : "") || siteFor(id, params, firm);
  const market = id.slice(0, 2);
  const brand = webSites.find(
    (x) =>
      x.id === id ||
      ("WEB:" + params.get("brand") === x.id && id.startsWith("OSM:")),
  );
  const publicName =
    firm?.declared ||
    firm?.name?.split(/\s*[/（(]/)[0] ||
    brand?.name ||
    slug.replace(/-/g, " ") ||
    (/^(OSM:|CA:)/.test(id) ? params.get("publicName") : "") ||
    "";
  const region =
    brand?.country === "墨西哥"
      ? "MX"
      : brand?.country === "哥伦比亚"
        ? "CO"
        : brand
          ? "PE"
          : market;
  const web = async (name: string) => {
    Object.assign(
      out,
      await searchContacts(name, region, params.get("pauseWeb") === "1"),
    );
  };

  const tasks: Promise<unknown>[] = [];
  const registration =
    id.startsWith("PE:") && slug && !firm?.person
      ? registry(id, slug, out).catch(() => {
          out.failed++;
          return undefined;
        })
      : Promise.resolve(undefined);
  if (site) tasks.push(business(site, id, out, registration, deep));
  if (id.startsWith("GB:")) {
    let name = "";
    tasks.push(
      directors(id.slice(3), out, (n) => {
        name = n;
      }).finally(async () => {
        if (deep) await web(name);
      }),
    );
  } else if (deep) tasks.push(web(publicName));
  const record = reviews[id];
  if (id.startsWith("PE:") && slug && !firm?.person) tasks.push(registration);
  const settled = await Promise.allSettled(tasks);
  out.failed += settled.filter((x) => x.status === "rejected").length;
  if (
    record &&
    !record.second &&
    !out.people.some((x) => x.url === record.url)
  ) {
    const { name, title, url, observed } = record;
    out.people.push({ name, title, url, observed });
  }
  if (!tasks.length && !record && !firm?.person && !firm?.clue)
    out.notice = "暂无可核对的官网或公开登记来源，未发起外部查询。";
  const seen = new Set<string>();
  const priority = (t: string) =>
    purchaseRole.test(t) ? 0 : /general|director|CEO/i.test(t) ? 1 : 2;
  out.people = out.people
    .sort(
      (a, b) =>
        priority(a.title) - priority(b.title) ||
        Number(!!b.second) - Number(!!a.second),
    )
    .filter((x) => {
      const key = x.name.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 3);
  return out;
}
