import { countriesFor, type Missing } from "../intel/signal";
export const markets = {
  墨西哥: ["墨西哥城", "瓜达拉哈拉", "蒙特雷", "普埃布拉", "蒂华纳"],
  巴西: ["圣保罗", "里约热内卢", "库里蒂巴", "萨尔瓦多"],
  西班牙: ["马德里", "巴塞罗那", "瓦伦西亚", "塞维利亚"],
  美国: ["洛杉矶", "纽约", "休斯敦", "迈阿密"],
  俄罗斯: ["莫斯科", "圣彼得堡", "喀山", "叶卡捷琳堡"],
  阿联酋: ["迪拜", "阿布扎比", "沙迦"],
};
export const roles = ["经销商", "批发商", "进口商", "品牌商"];
export const sources = ["企业官网", "地图", "社交媒体", "海关数据"];
export const steps = [
  "分析产品与目标市场",
  "生成当地语言关键词",
  "搜索潜在客户",
  "核对官网与采购品类",
  "比对开发库和正式客户",
  "核对模拟进口记录与目标品类",
  "评估等级并整理结果",
];
export type Criteria = {
  market: keyof typeof markets;
  product: string;
  roles: string[];
  sources: string[];
  requirements: string;
};
export const example: Criteria = {
  market: "墨西哥",
  product: "美甲灯、美甲打磨机",
  roles: roles.slice(0, 3),
  sources: sources.slice(0, 3),
  requirements: "优先有批发渠道的公司，排除个人零售商和美甲店。",
};
export type Task = Criteria & {
  id: number;
  progress: number;
  paused: boolean;
  saved: string[];
};
export function task(criteria: Criteria, id: number): Task {
  return {
    ...criteria,
    id,
    progress: id === 0 ? 100 : 0,
    paused: false,
    saved: [],
  };
}
export function status(t: Task) {
  if (t.progress < 100) return t.paused ? "已暂停" : "运行中";
  return t.saved.length === 10 ? "审核完成" : "待审核";
}
const companies = [
  "Luna Pro Tools",
  "Ámbar Pro Beauty",
  "Vela Cosmetics",
  "Nova Nail Studio Supply",
  "Prisma Distribución",
  "Marea Beauty Lab",
  "Cielo Professional",
  "Oliva Nails",
  "Aurora Belleza",
  "Aster Pro Store",
  "Vita Nail Group",
  "Tierra Beauty",
];
const reasons = {
  A: "经营目标品类，具备多城市分销渠道，产品匹配度高。",
  B: "有相关产品目录，采购周期和订单规模仍需核实。",
  C: "经营相邻品类，暂缺直接采购该产品的证据。",
};
export function prospects(t: Task) {
  const cities = markets[t.market];
  const linked = countriesFor(t.market);
  const offset = linked[0]?.city === cities[0] ? 0 : 1;
  return companies.map((fallback, i) => {
    const name = linked[i - offset]?.name ?? fallback;
    const grade = (
      ["A", "A", "B", "A", "B", "B", "C", "A", "C", "B", "A", "B"] as const
    )[i];
    return {
      name,
      country: t.market,
      buyerId: linked[i - offset]?.id,
      missing: (i % 2 ? "暂未查到" : "数据源未覆盖") as Missing,
      contacted: i >= 10,
      grade,
      reason: reasons[grade],
      city: linked[i - offset]?.city ?? cities[i % cities.length],
      role: t.roles[i % t.roles.length],
      source: t.sources[i % t.sources.length],
      duplicate:
        i === 10
          ? "开发库已有相同官网"
          : i === 11
            ? "正式客户中存在同名公司"
            : "",
      saved: t.saved.includes(name),
      initials: name
        .split(" ")
        .slice(0, 2)
        .map((s) => s[0])
        .join(""),
      index: i,
    };
  });
}
export type Prospect = ReturnType<typeof prospects>[number];
export function saveSelection(t: Task, selection: string[]) {
  if (t.progress !== 100) return t;
  const added = prospects(t).filter(
    (c) => !c.saved && !c.duplicate && selection.includes(c.name),
  );
  return { ...t, saved: [...t.saved, ...added.map((c) => c.name)] };
}
