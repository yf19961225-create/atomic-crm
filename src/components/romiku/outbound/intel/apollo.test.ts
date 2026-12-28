import { expect, it } from "vitest";
import { apolloGroup, domainOf } from "../../../../../shared/apollo";
import { readCandidates } from "./apolloCsv";
const rows = [
  {
    id: "1",
    name: "Demo",
    domain: "demo.example",
    reviewDomain: "corp.example",
  },
];
const header =
  "\uFEFFFirst Name,Last Name,Title,Company Name,Website,Email,Email Status,Mobile Phone,Person Linkedin Url,Primary Email Catch-all Status\r\n";
const record =
  "A,B,Head of Imports,Demo,https://www.corp.example,ab@corp.example,Verified,123456,https://bad.example/,Not Catch-all";
const parse = (s: string) => readCandidates(header + s, rows).matches.get("1");
it("accepts reviewed domains and keeps the phone and unsafe links out", () => {
  const p = parse(record);
  expect(
    parse(
      record.replace("https://bad.example/", "http://www.linkedin.com/in/demo"),
    )?.source,
  ).toBe("https://www.linkedin.com/in/demo");
  expect(p?.emailHint).toBe("ab@corp.example");
  expect(p?.sourceStatus).toBe("Apollo 标记已验证");
  expect(JSON.stringify(p)).not.toMatch(/123456|bad.example/);
  expect(parse(record.replace("Verified", "Verifying"))?.sourceStatus).toBe(
    "Apollo 验证中",
  );
});
it("rejects ambiguous and unrelated companies", () => {
  expect(
    readCandidates(header + record, [...rows, { ...rows[0], id: "2" }]).skipped,
  ).toBe(1);
  expect(parse(record.replace("www.corp", "www.unknown"))).toBeUndefined();
  expect(domainOf("https://demo.example@other.example")).toBe("");
  expect(domainOf("gmail.com")).toBe("");
  expect(() => readCandidates("other,csv\na,b", rows)).toThrow();
});
it("does not treat generic, catch-all, invalid or different-domain email as personal", () => {
  for (const r of [
    record.replace("ab@", "info@"),
    record.replace("Not Catch-all", "Catch-all"),
    record.replace("Verified", "Invalid"),
    record.replace("@corp", "@other"),
  ])
    expect(parse(r)?.emailHint).toBeUndefined();
});
it("prioritizes buyers over general roles, one per company", () => {
  for (const title of [
    "Coordinadora de Planificación y Abastecimiento",
    "Jefe de Compras",
    "Purchasing Manager",
  ])
    expect(apolloGroup(title)).toBe("采购 / 进口");
  for (const title of [
    "Sales Manager",
    "Product Owner",
    "Purchasing Assistant",
  ])
    expect(apolloGroup(title)).toBe("");
  const result = readCandidates(
    header + record.replace("Head of Imports", "Owner") + "\n" + record,
    rows,
  );
  expect(result.skipped).toBe(1);
  expect(result.matches.get("1")?.title).toBe("Head of Imports");
});
