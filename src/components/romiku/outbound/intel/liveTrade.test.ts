import { expect, test } from "vitest";
import {
  dianFile,
  publicLink,
  sunatFile,
  type Week,
  type Directory,
} from "../../../../../shared/tradeSources";
import { choice, statement } from "./archive";
import { prepareReport } from "./liveTrade";
const week: Week = {
  from: "2026-01-05",
  to: "2026-01-11",
  file: "ma05110126.zip",
  hs: "1234567890",
  fetchedAt: "2026-01-14",
  companies: [
    {
      ruc: "20111111111",
      name: "Company",
      lines: ["CN", "US"].map((origin, i) => ({
        date: "2026-01-09",
        key: "1:2:3:" + i,
        origin,
        description: "sample",
        file: "ma05110126.zip",
        row: i + 1,
      })),
    },
  ],
};
test("Discovery excludes same-country archived tax IDs without hiding official results or merging previous weeks", () => {
  const first = prepareReport(week, [], false);
  const current = prepareReport(week, first.results, false);
  expect(current.results[0].summary).toMatchObject({
    count: 1,
    china: 1,
    trace: { hs: week.hs },
  });
  expect(choice(current.results[0], true).lead.source).toContain(week.hs);
  expect(prepareReport(week, first.results, true).results).toHaveLength(0);
});
test("DIAN preserves period evidence without inventing dates or product-level volumes", () => {
  const report: Directory = {
    hs: week.hs,
    year: "2026",
    month: 10,
    fetchedAt: "2026-12-27",
    companies: [
      { nit: "20111111111", name: "Company", codes: [week.hs], row: 10 },
    ],
  };
  const a = prepareReport(report, prepareReport(week, [], false).results, true)
    .results[0];
  expect(a.summary.latest).toBe("");
  expect(statement(a.summary)).toContain("1–10");
  expect(statement(a.summary)).not.toContain("票");
  expect(choice(a, false).lead.archive?.trace?.row).toBe(10);
});
test("only official filenames and safe public links are clickable", () => {
  expect(sunatFile("../ma05110126.zip")).toBe("");
  expect(dianFile("2026?")).toBe("");
  expect(publicLink("javascript:alert(1)")).toBe("");
  expect(publicLink("https://a:b@example.com/")).toBe("");
  expect(publicLink(sunatFile(week.file))).toContain(week.file);
});
