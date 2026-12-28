import { expect, test } from "vitest";
import {
  choice,
  channelResults,
  indexCompany,
  linkedSources,
  type Company,
} from "./archive";

const history: Company["history"] = [
  {
    file: "report.xlsx",
    row: 1,
    name: "Example brand",
    source: "",
    note: "",
    risk: "",
    product: "polish",
    grade: "B",
    score: 78,
  },
];
const lines: Company["lines"] = [
  {
    date: "2026-10-10",
    key: "1:2:3:4",
    origin: "CN",
    description: "ESMALTE",
    file: "week.zip",
    row: 10,
  },
];
function buyer(id: string, extra: Partial<Company>) {
  return indexCompany({
    id,
    country: "秘鲁",
    city: "",
    tax: "RUC " + id.split(":")[1],
    name: "Example",
    role: "",
    grade: "",
    score: null,
    product: "",
    website: "",
    angle: "",
    lines: [],
    history: [],
    ...extra,
  });
}
test("source evidence determines membership before search, regardless of rating or company name", () => {
  const report = buyer("PE:20000000001", { history }),
    both = buyer("PE:20000000002", {
      history,
      lines,
      declared: "Example importer",
    }),
    declaration = buyer("PE:20000000003", {
      grade: "A",
      lines: [{ ...lines[0], date: "2026-10-11" }],
    });
  const pool = [report, both, declaration, buyer("PE:20000000004", {})];
  const ai = channelResults(pool, false),
    customs = channelResults(pool, true);
  expect(ai).toEqual([report, both]);
  expect(customs).toEqual([declaration, both]);
  expect(pool.filter(linkedSources)).toEqual([both]);
  expect(ai[1]).toBe(customs[1]);
  expect(ai[1].search).toContain("example importer");
  expect(customs[1].search).toContain("example brand");
  expect(choice(ai[1], false).lead.archive).toEqual(
    choice(customs[1], true).lead.archive,
  );
  expect(pool[0]).toBe(report);
});
