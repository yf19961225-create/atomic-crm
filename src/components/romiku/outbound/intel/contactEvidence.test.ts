import { expect, test } from "vitest";
import { lookupKey, roleLabel } from "../../../../../shared/contactEvidence";
import {
  parseBusinessPage,
  officers,
  britishMatch,
  peruManager,
} from "../../../../../server/contactParsing";
const url = "https://firm.example/team",
  observed = "2026-11-15T00:00:00Z";
const review = {
  name: "Luz Andrade",
  title: "Gerente de Compras",
  email: "luz@firm.example",
  whatsapp: "+51912345678",
  url,
  observed,
  second: "https://association.example/team",
};
const html =
  '<h2>Luz Andrade</h2><div>Gerente de Compras</div><a href="mailto:luz@firm.example">luz@firm.example</a><a href="https://wa.me/51912345678">WhatsApp: +51 912345678</a>';
test("require a matching second source and direct, explicit business channels", () => {
  const hit = parseBusinessPage(html, url, observed, review).people[0];
  expect(hit).toMatchObject({
    email: review.email,
    whatsapp: review.whatsapp,
    second: review.second,
  });
  expect(roleLabel(hit.title)).toBe("采购岗位");
  for (const evidence of [
    undefined,
    { ...review, name: "Luis Andrade" },
    { ...review, title: "CEO" },
    { ...review, second: url },
    { ...review, observed: "2020-02-02" },
  ]) {
    const candidate = parseBusinessPage(html, url, observed, evidence)
      .people[0];
    expect(candidate.email).toBeUndefined();
    expect(candidate.whatsapp).toBeUndefined();
  }
  expect(
    parseBusinessPage(html.replaceAll("luz@", "info@"), url, observed, review)
      .people[0].email,
  ).toBeUndefined();
});
test("no script, login, unrelated or lookalike links and no guessed WhatsApp", () => {
  const x = parseBusinessPage(
    "<script>" +
      html +
      '</script><a href="/team">Team</a><a href="/login">Login</a><a href="https://other.example/team">Team</a><a href="tel:+51999999999">phone</a><a href="https://wa.me.bad.example/51999999999">not WhatsApp</a><a href="https://api.whatsapp.com/send/?phone=51999999991&amp;text=abc">chat</a><a href="mailto:ventas@firm.example">ventas</a>',
    url,
    observed,
  );
  expect(x.people).toEqual([]);
  expect(x.pages).toEqual([url]);
  expect(x.whatsapp).toEqual([{ value: "+51999999991", url }]);
  expect(x.backup).toEqual([{ value: "ventas@firm.example", url }]);
});
test("UK registry must be unambiguous, by company and postcode, directors still active", () => {
  const row =
    '<li class="type-company"><a href="/company/12345678">Example Ltd</a><p>London, SW1A 1AA</p></li>';
  expect(britishMatch(row, "Example Limited", "SW1A1AA")).toBe("12345678");
  expect(britishMatch(row, "Example Ltd", "M1 1AA")).toBeUndefined();
  expect(britishMatch(row + row, "Example Ltd", "SW1A1AA")).toBeUndefined();
  const source =
    '<h1>Example Ltd</h1><span id="officer-name-1">Luz Andrade</span><span id="officer-status-tag-1">Active</span><dd id="officer-role-1">Director</dd>';
  expect(officers(source, "Example Ltd", url, observed)).toHaveLength(1);
  expect(
    officers(
      source.replace("Active", "Resigned"),
      "Example Ltd",
      url,
      observed,
    ),
  ).toEqual([]);
  expect(officers(source, "Other Ltd", url, observed)).toEqual([]);
});
test("Peru checks exact RUC and avoids truncated and CRM names", () => {
  const source =
    "<title>Firm - RUC 20123456789</title><tr><td>LUZ ANDRADE</td><td>GERENTE GENERAL</td></tr>";
  expect(peruManager(source, "20123456789", url, observed)).toHaveLength(1);
  expect(peruManager(source, "20123456788", url, observed)).toEqual([]);
  const a = {
    id: "PE:20123456789",
    country: "秘鲁",
    name: "private",
    website: "",
    declared: "UÑAS S.A.C.",
  };
  expect(lookupKey(a)).toContain("registry=unas-sac");
  expect(lookupKey({ ...a, truncated: true })).not.toContain("registry");
  expect(lookupKey(a)).not.toContain("private");
});
test("an independent registry match can attribute new business channels without a stored review", () => {
  const manager = {
    name: "LUZ ANDRADE",
    title: "GERENTE GENERAL",
    url: "https://www.datosperu.org/empresa-sample-20123456789.php",
    observed,
  };
  const live = html.replace("Gerente de Compras", "Gerente General");
  const hit = parseBusinessPage(live, url, observed, undefined, manager)
    .people[0];
  expect(hit.email).toBe(review.email);
  expect(hit.whatsapp).toBe(review.whatsapp);
  expect(
    parseBusinessPage(live, url, observed, undefined, {
      ...manager,
      name: "LUZ ANDRES",
    }).people[0].email,
  ).toBeUndefined();
  expect(
    parseBusinessPage(
      live.replace("WhatsApp:", "Phone:"),
      url,
      observed,
      undefined,
      manager,
    ).people[0].whatsapp,
  ).toBeUndefined();
});
