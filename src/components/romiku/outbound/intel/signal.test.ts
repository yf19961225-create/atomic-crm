import { expect, test } from "vitest";
import { buyers, volume } from "../customs/trade";
import { example, markets, prospects, saveSelection, task } from "../wyd/demo";
import { analyze, examples, satisfies, targetIds } from "./signal";

test("trade evidence reconciles across buyer, suppliers, categories, months and scores", () => {
  const people = [...examples(false), ...examples(true)];
  expect(people.filter((p) => analyze(p))).toHaveLength(buyers.length);
  for (const p of people) {
    const s = analyze(p);
    if (!s) {
      expect(p.missing).toBeTruthy();
      continue;
    }
    expect(s.buyer.name).toBe(p.name);
    expect(s.buyer.country).toBe(p.country);
    expect(s.vendors.reduce((a, v) => a + v.units, 0)).toBe(s.buyer.units);
    expect(s.monthly.reduce((a, n) => a + n, 0)).toBe(s.buyer.count);
    expect(volume(s.china)).toBe(
      s.vendors
        .filter((v) => v.country === "中国")
        .reduce((a, v) => a + v.units, 0),
    );
    expect(s.parts.reduce((a, t) => a + t[2], 0)).toBe(100);
    expect(s.score).toBe(s.parts.reduce((a, t) => a + t[1], 0));
    expect(s.score).toBeLessThanOrEqual(100);
  }
});
test("absent evidence is unscored even when name equals a known importer", () => {
  const p = { ...examples(false)[0], buyerId: undefined };
  expect(analyze(p)).toBeNull();
  expect(satisfies(p, null, ["待核实"])).toBe(true);
  expect(satisfies(p, null, ["有进口记录"])).toBe(false);
  expect(analyze({ ...p, buyerId: 999 })).toBeNull();
});
test("filters use actual sample purchases, category and China subset", () => {
  const p = examples(false)[0];
  const s = analyze(p, "美甲灯、美甲打磨机")!;
  expect(targetIds("SG726")).toEqual([1]);
  expect(
    satisfies(p, s, [
      "有中国采购",
      "超过 10 笔",
      "近 90 天采购",
      "目标品类",
      "高匹配",
    ]),
  ).toBe(true);
  expect(s.interval).toBeGreaterThan(0);
  expect(volume(s.matched)).toBe(11580);
  expect(analyze(p, "无关品类")?.priority).toBe("先核实品类");
  expect(satisfies(p, analyze(p, "美甲灯"), ["高匹配"])).toBe(false);
  const zero = examples(false).find((r) => r.buyerId === 2)!;
  expect(satisfies(zero, analyze(zero), ["有中国采购"])).toBe(false);
  expect(satisfies(zero, analyze(zero), ["有进口记录"])).toBe(true);
  expect(
    satisfies(p, analyze(examples(false).find((r) => r.buyerId === 11)!), [
      "近 90 天采购",
    ]),
  ).toBe(false);
});
test("all preview markets keep the same customer identities after bulk selection", () => {
  for (const market of Object.keys(markets) as (keyof typeof markets)[]) {
    const t = task({ ...example, market }, 0);
    const names = prospects(t)
      .filter((r) => !r.duplicate)
      .map((r) => r.name);
    expect(new Set(names).size).toBe(10);
    const selected = prospects(saveSelection(t, names));
    expect(selected.filter((r) => r.saved).map((r) => r.name)).toEqual(names);
    for (const r of selected) {
      const s = analyze(r);
      if (s)
        expect([s.buyer.name, s.buyer.country, s.buyer.city]).toEqual([
          r.name,
          r.country,
          r.city,
        ]);
    }
  }
});

test("only ROMIKU sales orders qualify, regardless of customs evidence or score", () => {
  const leads = examples(false),
    customers = examples(true);
  expect(customers.length).toBeGreaterThan(0);
  expect(customers.every((p) => p.orderNo?.startsWith("DEMO-OD-"))).toBe(true);
  expect(customers.some((p) => !analyze(p))).toBe(true);
  expect(leads.every((p) => !p.orderNo)).toBe(true);
  expect(leads.some((p) => (analyze(p)?.score ?? 0) > 90)).toBe(true);
  const formalNames = new Set(customers.map((p) => p.name));
  expect(leads.some((p) => formalNames.has(p.name))).toBe(false);
  for (const market of Object.keys(markets) as (keyof typeof markets)[]) {
    const batch = task({ ...example, market }, 0);
    const all = prospects(batch);
    expect(all.some((p) => formalNames.has(p.name))).toBe(false);
    saveSelection(
      batch,
      all.map((p) => p.name),
    );
    expect(examples(true)).toEqual(customers);
  }
});
