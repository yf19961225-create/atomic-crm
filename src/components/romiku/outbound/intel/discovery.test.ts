import { expect, test } from "vitest";
import { zhSummary } from "./bilingual";
import { prepareDiscovery } from "./discovery";
import { statement, choice } from "./archive";
import { lookup } from "./follow";
import { terms, type Research } from "../../../../../shared/publicResearch";
test("Bilingual lookup preserves commercial meaning, distinguishes gel and unknown products", () => {
  expect(
    zhSummary(
      "ESMALTE DE UÑAS |15ML| FORMA COSMETICA : GEL | PAYMENTS TERM:180 DAYS BEFORE THE SHIP ARRIVED",
    ),
  ).toBe("甲油胶 · 15 毫升 · 付款条款原文为船到港前 180 天");
  expect(
    zhSummary("ESMALTE DE UÑAS | 20ML - 15ML | FORMA COSMETICA: ESMALTE"),
  ).toBe("指甲油 · 20 毫升 / 15 毫升");
  expect(zhSummary("unrecognized item")).toBe("");
  expect(terms("打磨机")).toContain("torno");
});
const r: Research = {
  kind: "map",
  title: "Lima",
  source: "",
  time: "",
  note: "",
  rows: [
    {
      id: "OSM:node:1",
      country: "秘鲁",
      name: "Example",
      website: "https://example.com",
      city: "利马",
      finding: {
        kind: "map",
        period: "",
        observed: "",
        label: "美容店",
        url: "",
        detail: "",
      },
    },
  ],
};
test("Map leads are not purchases and a domain match needs review", () => {
  const b = prepareDiscovery(r, [])[0];
  expect(b.summary.count).toBe(0);
  expect(statement(b.summary)).toContain("待核实");
  expect(
    lookup(choice(b, false).lead, {
      leads: [
        {
          id: 1,
          name: "Other",
          website: "https://www.example.com/about",
          country: "秘鲁",
        },
      ],
      customers: [],
    }).blocked,
  ).toContain("域名");
});
test("Site evidence attaches only to the same archive identity", () => {
  const b = prepareDiscovery(r, [])[0];
  b.summary.grade = "A";
  expect(prepareDiscovery({ ...r, kind: "web" }, [b])[0].summary.grade).toBe(
    "A",
  );
  expect(
    prepareDiscovery({ ...r, rows: [{ ...r.rows[0], id: "different" }] }, [
      b,
    ])[0].summary.grade,
  ).toBe("");
});
