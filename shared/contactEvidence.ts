export type Lead = {
  name: string;
  title: string;
  url: string;
  observed: string;
  second?: string;
  checked?: string;
  email?: string;
  whatsapp?: string;
};
export type Channel = { value: string; url: string };
export type Contacts = {
  people: Lead[];
  links?: EvidenceLink[];
  leads?: EvidenceLink[];
  searchStatus?: WebState;
  caution?: string;
  uncertain?: Channel[];
  whatsapp: Channel[];
  backup?: Channel[];
  sites: string[];
  failed: number;
  notice: string;
  at: string;
};
export function companySlug(s: string) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
export function lookupKey(a: {
  id: string;
  declared?: string;
  website: string;
  name: string;
  country: string;
  truncated?: boolean;
  finding?: { kind: string };
}) {
  const params = new URLSearchParams({ people: a.id });
  if (/^PE:20\d{9}$/.test(a.id) && a.declared && !a.truncated) {
    const slug = companySlug(a.declared);
    if (slug && slug.length <= 80) params.set("registry", slug);
  }
  if (a.id.startsWith("OSM:") && a.website) {
    try {
      const host = new URL(a.website).hostname.replace(/^www\./, "");
      if (host.split(".")[0] === companySlug(a.name)) {
        params.set("brand", host);
        params.set("market", a.country);
      }
    } catch {
      /* Only known business sources are eligible. */
    }
  }
  if (
    a.finding &&
    ["ca", "map"].includes(a.finding.kind) &&
    a.name.length <= 100
  )
    params.set("publicName", a.name);
  return "?" + params;
}
export function roleLabel(title: string) {
  if (purchaseRole.test(title)) return "采购岗位";
  if (/gerente general|general manager/i.test(title)) return "总经理";
  if (
    /commercial|comercial|sales|business development|account manager/i.test(
      title,
    )
  )
    return "商务 / 销售";
  if (/^director$/i.test(title)) return "登记董事";
  return "管理岗位";
}

export type EvidenceLink = { label: string; url: string; source?: string };
export type WebState =
  | "complete"
  | "limited"
  | "unavailable"
  | "partial"
  | "noIdentity";
export const purchaseRole =
  /purchas|procurement|compras|comprador|sourcing|abastecimiento|importaciones|category (?:manager|buyer)|buyer|suprimentos|gerente de categor[ií]a|import manager|采购|品类/i;
export const searchLabels: Record<WebState, string> = {
  complete: "已查公开网页，搜索线索需核对",
  limited: "免费网页搜索限流，已保留其他来源的结果",
  unavailable: "免费网页搜索暂不可用，结果可能不全",
  partial: "部分网页搜索未完成，已保留可用结果",
  noIdentity: "缺少可公开查询的企业名称，未发送搜索请求",
};
export function contactStats(r: Contacts) {
  return {
    people: r.people.length > 0,
    buyers: r.people.some((x) => purchaseRole.test(x.title)),
    email: r.people.some((x) => !!x.email),
    direct: r.people.some((x) => !!x.whatsapp),
    company: r.whatsapp.length > 0,
    links: !!r.links?.length,
    partial: !!r.failed || !!(r.searchStatus && r.searchStatus !== "complete"),
  };
}
