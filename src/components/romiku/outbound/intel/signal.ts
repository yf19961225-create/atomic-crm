import type { Profile } from "./archive";
import {
  buyers,
  existing,
  salesOrders,
  products,
  records,
  sellers,
  summarize,
  volume,
} from "../customs/trade";

// Fixture keys only. Never resolve a customer by its name or list position.
export const models = ["SUNWY-08-D", "SG726", "WL007", "SZ85"];
export const cutOff = "2026-12-31";
export const filters = [
  "有进口记录",
  "有中国采购",
  "目标品类",
  "近 90 天采购",
  "超过 10 笔",
  "高匹配",
  "尚未联系",
  "待核实",
] as const;
export type Filter = (typeof filters)[number];
export type Missing = "暂未查到" | "数据源未覆盖";
export type Person = {
  archive?: Profile;
  name: string;
  country: string;
  city: string;
  role: string;
  grade: string;
  buyerId?: number;
  missing?: Missing;
  orderNo?: string;
  contacted: boolean;
};
export const countriesFor = (market: string) =>
  buyers
    .map(([name, country, city], id) => ({ name, country, city, id }))
    .filter((b) => b.country === market && !existing.has(b.id));

export function targetIds(keyword: string) {
  const tokens = keyword
    .trim()
    .toLowerCase()
    .split(/[、，,;/；]+/)
    .map((x) => x.trim())
    .filter(Boolean);
  return products.flatMap((p, i) =>
    !tokens.length ||
    tokens.some(
      (q) =>
        q.includes(p.name) ||
        p.name.includes(q) ||
        p.alias.includes(q) ||
        models[i].toLowerCase() === q,
    )
      ? [i]
      : [],
  );
}

export function analyze(person: Person, keyword = "") {
  const rows = records.filter((r) => r.buyer === person.buyerId);
  const buyer = summarize(rows, "buyer")[0];
  if (!buyer) return null;
  const target = targetIds(keyword);
  const china = rows.filter((r) => sellers[r.seller][1] === "中国");
  const matched = rows.filter((r) => target.includes(r.product));
  const proportion = volume(matched) / buyer.units;
  const days = (Date.parse(cutOff) - Date.parse(buyer.last)) / 86400000;
  const recent = days < 90;
  const vendors = summarize(rows, "seller").map((v) => {
    const first = v.items.some((r) => r.date < "2026-07-01");
    const second = v.items.some((r) => r.date >= "2026-07-01");
    return {
      ...v,
      period:
        first && second
          ? "上下半年均有交易"
          : first
            ? "仅上半年有记录"
            : "仅下半年有记录",
    };
  });
  const interval =
    rows.length < 2
      ? null
      : Math.round(
          (Date.parse(buyer.last) - Date.parse(rows[rows.length - 1].date)) /
            86400000 /
            (rows.length - 1),
        );
  const monthly = Array.from(
    { length: 12 },
    (_, i) => rows.filter((r) => Number(r.date.slice(5, 7)) === i + 1).length,
  );
  const parts: [string, number, number][] = [
    [
      "进口频率与规模",
      Math.round(
        15 * Math.min(1, rows.length / 12) +
          10 * Math.min(1, buyer.units / 10000),
      ),
      25,
    ],
    ["目标品类件数占比", Math.round(25 * proportion), 25],
    ["最近采购", days < 30 ? 15 : recent ? 10 : days < 180 ? 5 : 0, 15],
    ["中国采购件数占比", Math.round((15 * volume(china)) / buyer.units), 15],
    [
      "渠道规模（样例）",
      person.grade === "A" ? 10 : person.grade === "B" ? 7 : 4,
      10,
    ],
    ["联系方式（样例）", person.contacted ? 5 : 2, 5],
    ["主体核验（样例）", person.orderNo ? 5 : 3, 5],
  ];
  const score = parts.reduce((total, [, points]) => total + points, 0);
  const priority =
    matched.length === 0
      ? "先核实品类"
      : score >= 75
        ? "优先跟进"
        : score >= 50
          ? "建议跟进"
          : "持续观察";
  return {
    buyer,
    china,
    matched,
    proportion,
    days,
    recent,
    vendors,
    interval,
    monthly,
    parts,
    score,
    priority,
    related: buyer.mix.filter((p) =>
      target.includes(products.findIndex((x) => x.code === p.code)),
    ),
  };
}
export type Signal = ReturnType<typeof analyze>;
export function satisfies(p: Person, s: Signal, selected: Filter[]) {
  const flags: Record<Filter, boolean> = {
    有进口记录: !!s,
    有中国采购: !!s?.china.length,
    目标品类: !!s?.matched.length,
    "近 90 天采购": !!s?.recent,
    "超过 10 笔": !!s && s.buyer.count > 10,
    高匹配: !!s && s.proportion >= 0.6,
    尚未联系: !p.contacted,
    待核实: !s,
  };
  return selected.every((k) => flags[k]);
}

// The same company ID drives both views. A shipment or a matching name
// cannot stand in for a linked ROMIKU sales order.
export function examples(formal: boolean): Person[] {
  const people: Person[] = [0, 2, 3, 5, 7, 9, 11, 1, 4, 8, 10, 6].map(
    (id, index) => ({
      buyerId: id,
      name: buyers[id][0],
      country: buyers[id][1],
      city: buyers[id][2],
      role: ["经销商", "批发商", "进口商"][index % 3],
      grade: ["A", "A", "B", "B", "C"][index % 5],
      orderNo: salesOrders.get(id),
      contacted: salesOrders.has(id) || index % 3 === 1,
    }),
  );
  // These companies have no matched importer. Two have orders with us.
  for (const [id, name] of [
    [12, "Solana Commerce"],
    [13, "Coral Pro Lab"],
    [14, "Menta Nail Studio"],
    [15, "Isla Beauty Hub"],
  ] as const) {
    const mx = id % 2 === 0;
    people.push({
      name,
      country: mx ? "墨西哥" : "西班牙",
      city: mx ? "蒙特雷" : "马德里",
      role: mx ? "零售商" : "品牌商",
      grade: mx ? "B" : "C",
      orderNo: salesOrders.get(id),
      contacted: salesOrders.has(id),
      missing: mx ? "暂未查到" : "数据源未覆盖",
    });
  }
  return people.filter((p) => Boolean(p.orderNo) === formal);
}
