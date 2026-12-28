import type { DataProvider, RaRecord } from "ra-core";
import { readRelated, workflowResources } from "../workflow";
import { buyers, existing } from "../customs/trade";
import { statement } from "./archive";
import { analyze, type Person } from "./signal";

type Lead = Person & { duplicate?: string; reason?: string; source?: string };
export type Choice = {
  lead: Lead;
  origin: "AI 自主开发" | "海关数据";
  product: string;
};
export function customsChoice(id: number): Choice {
  const [name, country, city] = buyers[id];
  return {
    lead: {
      name,
      country,
      city,
      role: "进口商",
      grade: "",
      buyerId: id,
      contacted: false,
    },
    origin: "海关数据",
    product: "",
  };
}
const normalize = (s: string) =>
  s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
function identity(p: Lead) {
  if (p.archive) return "wyd:" + p.archive.id;
  return p.buyerId === undefined
    ? JSON.stringify([normalize(p.country), normalize(p.name)])
    : "buyer-" + p.buyerId;
}
// Shared by both entry points. The primary key prevents a second insert on a concurrent confirmation.
async function previewId(key: string) {
  const bytes = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode("romiku-preview:follow:v1:" + key),
    ),
  );
  const hex = Array.from(bytes.slice(0, 16), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    "8" + hex.slice(13, 16),
    "a" + hex.slice(17, 20),
    hex.slice(20),
  ].join("-");
}
type Snapshot = {
  key: string;
  origin: Choice["origin"];
  product: string;
  person: Person;
};
export function snapshot(record: RaRecord): Snapshot | undefined {
  const data = record.business_intelligence?.preview_follow_v1;
  if (!data?.person || data.key !== identity(data.person)) return;
  return data;
}
export async function directory(provider: DataProvider) {
  const [leads, customers] = await Promise.all([
    readRelated(
      provider,
      workflowResources.outbound,
      {},
      {
        perPage: 250,
        columns: [
          "id",
          "name",
          "country",
          "business_intelligence",
          "registration_number",
          "website",
          "archived_at",
        ],
      },
    ),
    readRelated(
      provider,
      workflowResources.customer,
      {},
      {
        perPage: 250,
        columns: ["id", "name", "country", "source_outbound_company_id"],
      },
    ),
  ]);
  return { leads, customers };
}
type Directory = Awaited<ReturnType<typeof directory>>;
export function lookup(
  p: Lead,
  db?: Directory,
): { id?: string; blocked?: string } {
  if (p.duplicate) return { blocked: p.duplicate };
  if (p.orderNo) return { blocked: "正式客户" };
  if (p.buyerId !== undefined && existing.has(p.buyerId))
    return { blocked: existing.get(p.buyerId) };
  if (!db) return {};
  const match = (r: RaRecord) =>
    normalize(r.name) === normalize(p.name) &&
    (!r.country || normalize(r.country) === normalize(p.country));
  const linked = db.leads.find((r) => snapshot(r)?.key === identity(p));
  if (
    db.customers.some(
      (r) => match(r) || (linked && r.source_outbound_company_id === linked.id),
    )
  )
    return { blocked: "正式客户已有相同公司" };
  if (linked)
    return linked.archived_at
      ? { blocked: "已有归档记录" }
      : { id: String(linked.id) };
  const a = p.archive;
  if (a) {
    if (a.website) {
      const domain = (s: string) => {
        try {
          return new URL(s).hostname.replace(/^www\./, "");
        } catch {
          return "";
        }
      };
      const site = domain(a.website);
      if (
        site &&
        !/^(instagram.com|facebook.com|linktr.ee|econexia.com)$/.test(site) &&
        db.leads.some(
          (r) =>
            domain(r.website) === site &&
            (!r.country || r.country === a.country),
        )
      )
        return { blocked: "客户库已有同域名公司，请核对" };
    }
    const number = a.id.split(":")[1];
    const same =
      !/^(GB|CA|OSM|WEB):/.test(a.id) &&
      db.leads.find((r) => {
        const digits = String(r.registration_number ?? "").replace(/\D/g, "");
        return (
          (!r.country || normalize(r.country) === normalize(a.country)) &&
          (digits === number ||
            (["智利", "哥伦比亚"].includes(a.country) &&
              digits.length === number.length + 1 &&
              digits.startsWith(number)))
        );
      });
    if (same) return { blocked: "客户库已有相同税号，请核对" };
    if (
      a.declared &&
      db.leads.some((r) => normalize(r.name) === normalize(a.declared!))
    )
      return { blocked: "客户库已有同名报关企业，请核对" };
  }
  if (db.leads.some(match)) return { blocked: "客户库已有同名公司，请核对" };
  return {};
}
export async function followSelected(
  provider: DataProvider,
  selected: Choice[],
) {
  if (
    import.meta.env.VITE_DEPLOYMENT_ENV !== "production" &&
    import.meta.env.VITE_DEPLOYMENT_ENV !== "preview"
  )
    throw new Error("当前环境未启用外贸开发");
  if (!selected.length) return;
  const db = await directory(provider);
  for (const { lead: p, origin, product } of selected) {
    const found = lookup(p, db);
    if (found.id) continue;
    if (found.blocked) throw new Error(p.name + " · " + found.blocked);
    const key = identity(p);
    const a = p.archive;
    const signal = a ? null : analyze(p, product);
    const person: Person = {
      name: p.name,
      country: p.country,
      city: p.city,
      role: p.role,
      grade: p.grade,
      buyerId: p.buyerId,
      archive: a,
      missing: p.missing,
      contacted: false,
    };
    const info: Snapshot = { key, origin, product, person };
    const data = {
      id: await previewId(key),
      name: p.name,
      country: p.country,
      city: p.city,
      customer_type: p.role,
      ...(a
        ? {
            ...(!/^(GB|CA|OSM|WEB):/.test(a.id)
              ? { registration_number: a.tax }
              : {}),
            website: a.website || null,
          }
        : {}),
      grade: p.grade || null,
      status: "to_develop",
      purchasing_categories: product
        ? product
            .split(/[、，,;/；]+/)
            .map((v) => v.trim())
            .filter(Boolean)
        : (signal?.related.map((r) => r.name) ?? []),
      business_intelligence: {
        preview_follow_v1: info,
        operations: [origin, p.source, p.reason].filter(Boolean).join(" · "),
        purchasing_scale: a
          ? statement(a)
          : signal
            ? signal.buyer.count + " 笔 / " + signal.buyer.units + " 件（模拟）"
            : "",
        previous_suppliers: signal?.vendors.map((x) => x.name).join("、") || "",
        china_suppliers:
          signal?.vendors
            .filter((v) => v.country === "中国")
            .map((v) => v.name)
            .join("、") || "",
        recent_imports: a
          ? a.latest
            ? "最近申报 " + a.latest + " · HS " + (a.trace?.hs ?? "3304300000")
            : a.trace || a.finding
              ? statement(a)
              : "本期未覆盖，见 WYD 历史摘要"
          : (signal?.buyer.last ?? ""),
        entry_angle: a
          ? a.angle
          : "先确认采购负责人和" +
            (product || signal?.related[0]?.name || "目标产品") +
            "的常用规格、采购频率，再提供匹配的报价。",
      },
    };
    try {
      const created = await provider.create(workflowResources.outbound, {
        data,
      });
      db.leads.push(created.data);
    } catch {
      const current = await directory(provider);
      if (!lookup(p, current).id)
        throw new Error(
          p.name + " 未能保存。请核对客户库后重试，已加入的不会重复创建。",
        );
    }
  }
}
