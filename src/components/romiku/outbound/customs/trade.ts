// Static fixtures only. 00 prefixes distinguish sample codes from real classifications.
export const products = [
  { name: "美甲灯", code: "000101", alias: "nail lamp uv led 光疗灯" },
  { name: "美甲打磨机", code: "000102", alias: "nail drill 磨甲机" },
  { name: "美甲吸尘器", code: "000103", alias: "dust collector" },
  { name: "美甲手枕", code: "000104", alias: "hand pillow arm rest" },
];
export const buyers = [
  ["Luma Nail Supply", "墨西哥", "墨西哥城", "MX"],
  ["Aster Pro Beauty", "美国", "洛杉矶", "US"],
  ["Vela Cosméticos", "巴西", "圣保罗", "BR"],
  ["Ámbar Studio Pro", "西班牙", "马德里", "ES"],
  ["Cielo Beauty Trading", "阿联酋", "迪拜", "AE"],
  ["Marea Nails", "墨西哥", "蒙特雷", "MX"],
  ["Prisma Beauty Lab", "美国", "迈阿密", "US"],
  ["Tierra Nail House", "西班牙", "巴塞罗那", "ES"],
  ["Oliva Professional", "巴西", "里约热内卢", "BR"],
  ["Aurora Beauty Pro", "俄罗斯", "莫斯科", "RU"],
  ["Iris Beauty Tools", "俄罗斯", "圣彼得堡", "RU"],
  ["Nova Nail Imports", "墨西哥", "瓜达拉哈拉", "MX"],
];
export const sellers = [
  ["璟湾美甲科技", "中国", "深圳", "CN"],
  ["晴屿美甲用品", "中国", "义乌", "CN"],
  ["澄星电子", "中国", "广州", "CN"],
  ["沐禾美甲工具", "中国", "宁波", "CN"],
  ["Haru Nail Lab", "韩国", "仁川", "KR"],
  ["Orchid Nail Tech", "越南", "胡志明市", "VN"],
];
export const countries = Array.from(new Set(buyers.map((b) => b[1])));
// Mock ROMIKU sales orders are independent of the customs shipments below.
export const salesOrders = new Map<number, string>([
  [6, "DEMO-OD-001"],
  [12, "DEMO-OD-002"],
  [13, "DEMO-OD-003"],
]);
export const existing = new Map<number, string>();
for (const [id, order] of salesOrders) {
  if (buyers[id]) existing.set(id, "已关联正式客户 · 本公司订单 " + order);
}
export type Shipment = {
  id: string;
  date: string;
  buyer: number;
  seller: number;
  product: number;
  units: number;
};
export type Side = "buyer" | "seller";
export type Query = {
  keyword: string;
  country: string;
  months: number;
  endMonth?: number;
  buyer?: number;
  seller?: number;
};
export const blank: Query = { keyword: "", country: "", months: 12 };
// Months are complete calendar buckets within the Jan–Dec 2026 sample period.
export const records: Shipment[] = buyers
  .flatMap((_, buyer) => {
    const count = [17, 14, 11, 13, 9, 8, 10, 5, 6, 5, 3, 2][buyer];
    return Array.from({ length: count }, (_, i) => {
      const m =
        12 -
        Math.floor((i * 12) / count) -
        (i % 4 === 2 ? 1 : 0) -
        (buyer >= 10 ? 4 : buyer >= 8 ? 2 : 0);
      const month = Math.max(1, m);
      const day = 26 - ((buyer * 3 + i * 13) % 25);
      return {
        id: "DEMO-" + String(1000 + buyer * 30 + i),
        date:
          "2026-" +
          String(month).padStart(2, "0") +
          "-" +
          String(day).padStart(2, "0"),
        buyer,
        seller:
          (((buyer * 2) % 5) +
            ([0, 1, 0, 2, 0, 1, 3][i % 7] % (4 - (buyer % 3)))) %
          sellers.length,
        product: (buyer + [0, 1, 0, 2, 1, 3, 0][i % 7]) % products.length,
        units: (3 + ((buyer * 7 + i * 11) % 23)) * 60,
      };
    });
  })
  .sort((a, b) => b.date.localeCompare(a.date));

export function matches(q: Query) {
  const k = q.keyword.trim().toLowerCase();
  return records.filter((r) => {
    const p = products[r.product],
      b = buyers[r.buyer],
      s = sellers[r.seller];
    return (
      (!q.country || q.country === b[1]) &&
      Number(r.date.slice(5, 7)) <= (q.endMonth ?? 12) &&
      Number(r.date.slice(5, 7)) > (q.endMonth ?? 12) - q.months &&
      (q.buyer === undefined || r.buyer === q.buyer) &&
      (q.seller === undefined || r.seller === q.seller) &&
      [p.name, p.code, p.alias, b[0], s[0]].some((x) =>
        x.toLowerCase().includes(k),
      )
    );
  });
}
export function volume(rows: Shipment[]) {
  return rows.reduce((n, r) => n + r.units, 0);
}
export function summarize(rows: Shipment[], side: Side, sort = "count") {
  const groups = new Map<number, Shipment[]>();
  for (const r of rows) {
    const key = r[side];
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(r);
  }
  return [...groups]
    .map(([id, items]) => {
      const [name, country, city, code] = (side === "buyer" ? buyers : sellers)[
        id
      ];
      const partners = new Set(
        items.map((r) => (side === "buyer" ? r.seller : r.buyer)),
      );
      const mix = products
        .map((p, i) => ({
          ...p,
          units: volume(items.filter((r) => r.product === i)),
        }))
        .filter((p) => p.units)
        .sort((a, b) => b.units - a.units);
      return {
        id,
        name,
        country,
        city,
        code,
        side,
        items,
        mix,
        partners: partners.size,
        units: volume(items),
        last: items[0].date,
        count: items.length,
      };
    })
    .sort(
      (a, b) =>
        (sort === "recent"
          ? 0
          : sort === "units"
            ? b.units - a.units
            : b.count - a.count) || b.last.localeCompare(a.last),
    );
}
export type Company = ReturnType<typeof summarize>[number];
export function addBuyer(ids: number[], id: number) {
  if (!buyers[id] || existing.has(id) || ids.includes(id)) return ids;
  return [...ids, id];
}
