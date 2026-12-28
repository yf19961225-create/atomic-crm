import { expect, test } from "vitest";
import { example, prospects, saveSelection, status, task } from "./demo";

test("review separates duplicate companies and keeps selection idempotent", () => {
  const batch = task(example, 0);
  const rows = prospects(batch);
  const names = rows.map((c) => c.name);
  expect(rows.filter((c) => c.duplicate)).toHaveLength(2);
  const half = saveSelection(batch, [names[0], names[0], names[11], "unknown"]);
  expect(half.saved).toEqual([names[0]]);
  expect(batch.saved).toEqual([]);
  const done = saveSelection(half, names);
  expect(done.saved).toHaveLength(10);
  expect(prospects(done).filter((c) => c.duplicate && c.saved)).toHaveLength(0);
  expect(status(done)).toBe("审核完成");
});
test("new tasks are independent, respect criteria and cannot save while running", () => {
  const batch = task(
    { ...example, market: "巴西", sources: ["地图"], roles: ["品牌商"] },
    1,
  );
  expect(status(batch)).toBe("运行中");
  expect(status({ ...batch, paused: true })).toBe("已暂停");
  const rows = prospects(batch);
  expect(rows[0].city).toBe("圣保罗");
  expect(rows.every((c) => c.source === "地图" && c.role === "品牌商")).toBe(
    true,
  );
  expect(saveSelection(batch, [rows[0].name])).toBe(batch);
});
