import { expect, test } from "vitest";
import {
  addBuyer,
  blank,
  existing,
  matches,
  products,
  records,
  sellers,
  summarize,
  volume,
} from "./trade";

test("the three views reconcile to the same transactions, including filtered totals", () => {
  expect(new Set(records.map((r) => r.id)).size).toBe(records.length);
  for (const rows of [
    records,
    matches({ ...blank, country: "墨西哥", months: 6 }),
    matches({ ...blank, keyword: "000103" }),
  ]) {
    expect(rows.length).toBeGreaterThan(0);
    for (const side of ["buyer", "seller"] as const) {
      const groups = summarize(rows, side);
      expect(groups.reduce((n, c) => n + c.units, 0)).toBe(volume(rows));
      expect(groups.reduce((n, c) => n + c.count, 0)).toBe(rows.length);
      for (const c of groups) {
        expect(c.mix.reduce((n, p) => n + p.units, 0)).toBe(c.units);
        expect(c.last).toBe(
          c.items
            .map((r) => r.date)
            .sort()
            .at(-1),
        );
        expect(c.partners).toBe(
          summarize(c.items, side === "buyer" ? "seller" : "buyer").length,
        );
      }
    }
  }
});
test("product, sample code, country and period combine with inclusive month boundaries", () => {
  const q = { ...blank, country: "墨西哥", months: 6 };
  const items = matches({ ...q, keyword: "美甲灯" });
  expect(items.length).toBeGreaterThan(0);
  expect(items).toEqual(matches({ ...q, keyword: " 000101 " }));
  expect(items).toEqual(matches({ ...q, keyword: "UV" }));
  expect(
    items.every(
      (r) => r.date >= "2026-07-01" && products[r.product].code === "000101",
    ),
  ).toBe(true);
  expect(matches({ ...blank, endMonth: 6, months: 4 })).toEqual(
    records.filter((r) => r.date >= "2026-03-01" && r.date < "2026-07-01"),
  );
  expect(matches({ ...blank, keyword: "unknown-sample" })).toEqual([]);
});
test("supplier to buyer filters also narrow the detailed records", () => {
  const filtered = matches({ ...blank, keyword: sellers[0][0] });
  expect(filtered).toEqual(matches({ ...blank, seller: 0 }));
  const buyer = summarize(filtered, "buyer")[0];
  expect(matches({ ...blank, buyer: buyer.id, seller: 0 })).toEqual(
    buyer.items,
  );
  expect(matches({ ...blank, keyword: buyer.name.toLowerCase() })).toEqual(
    matches({ ...blank, buyer: buyer.id }),
  );
  expect(summarize(records, "buyer", "units").map((c) => c.units)).toEqual(
    summarize(records, "buyer")
      .map((c) => c.units)
      .sort((a, b) => b - a),
  );
});
test("simulated additions cannot duplicate or modify other clients", () => {
  const before: number[] = [];
  const ids = addBuyer(before, 0);
  expect(before).toEqual([]);
  expect(ids).toEqual([0]);
  for (const id of [0, -1, ...existing.keys()])
    expect(addBuyer(ids, id)).toBe(ids);
});
