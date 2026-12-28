import type { Finding } from "../../../../../shared/publicResearch";
import { zhSummary } from "./bilingual";
import type { Choice } from "./follow";
export type Entry = {
  date: string;
  key: string;
  origin: string;
  description: string;
  file: string;
  row: number;
};
export type Company = {
  id: string;
  country: string;
  city: string;
  tax: string;
  name: string;
  role: string;
  grade: string;
  score: number | null;
  product: string;
  website: string;
  angle: string;
  clue?: { label: string; url: string };
  person?: {
    name: string;
    title: string;
    role: string;
    note: string;
    date: string;
    url: string;
  };
  finding?: Finding;
  trace?: {
    source: "SUNAT" | "DIAN";
    period: string;
    file: string;
    fetchedAt: string;
    hs: string;
    row: number;
    codes?: string[];
  };
  declared?: string;
  truncated?: boolean;
  history: {
    file: string;
    row: number;
    name: string;
    source: string;
    note: string;
    risk: string;
    product: string;
    grade: string;
    score: number;
  }[];
  lines: Entry[];
};
export function bills(lines: Entry[]) {
  return new Set(lines.map((x) => x.key.slice(0, x.key.lastIndexOf(":")))).size;
}
export function indexCompany({ lines, history, ...base }: Company) {
  const count = bills(lines);
  const china = bills(lines.filter((x) => x.origin === "CN"));
  const latest = lines[0]?.date || "";
  const summary = { ...base, count, china, latest };
  return {
    summary,
    lines,
    history,
    search: [
      base.name,
      base.declared,
      base.tax,
      base.id,
      base.city,
      base.product,
      base.country,
      base.role,
      base.website,
      base.person?.name,
      base.clue?.label,
      base.person?.title,
      base.finding?.detail,
      base.finding?.label,
      ...history.flatMap((x) => [x.name, x.product, x.note]),
      ...lines.flatMap((x) => [x.description, zhSummary(x.description)]),
      base.trace?.hs ?? (count ? "3304300000" : ""),
    ]
      .join(" ")
      .toLowerCase(),
  };
}
export type Buyer = ReturnType<typeof indexCompany>;
export type Profile = Buyer["summary"];
// A company can belong to both sources. Keep its complete profile on both sides.
export function inChannel(b: Buyer, customs: boolean) {
  return (customs ? b.lines : b.history).length > 0;
}
export function linkedSources(b: Buyer) {
  return inChannel(b, true) && inChannel(b, false);
}
export function channelResults(all: readonly Buyer[], customs: boolean) {
  const results = all.filter((b) => inChannel(b, customs));
  if (customs)
    results.sort(
      (a, b) =>
        b.summary.latest.localeCompare(a.summary.latest) ||
        b.summary.count - a.summary.count,
    );
  return results;
}

export function choice(b: Buyer, customs: boolean): Choice {
  const a = b.summary;
  return {
    origin: customs ? "海关数据" : "AI 自主开发",
    product: a.product,
    lead: {
      archive: a,
      name: a.name,
      country: a.country,
      city: a.city,
      grade: a.grade,
      role: a.role,
      contacted: false,
      source: a.finding
        ? a.finding.label
        : a.trace
          ? a.trace.source + " · HS " + a.trace.hs
          : a.count
            ? "SUNAT · HS 3304300000"
            : "WYD 历史资料",
      reason: a.tax,
    },
  };
}
export function statement(a: Profile) {
  if (a.trace?.source === "DIAN")
    return "主要进口编码含 " + a.trace.hs + " · " + a.trace.period;
  if (a.finding) {
    if (["gb", "ca"].includes(a.finding.kind))
      return a.finding.label + " · " + a.finding.period + " · 进口商名录";
    if (!a.count) return "商家线索 · 进口记录待核实";
  }
  return a.count
    ? a.count + " 票 · 含中国原产 " + a.china + " 票"
    : "仅历史摘要 · 无本期逐票明细";
}
