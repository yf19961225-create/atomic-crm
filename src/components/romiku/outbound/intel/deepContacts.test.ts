import { it, expect, vi, afterEach } from "vitest";
import { parseBusinessPage } from "../../../../../server/contactParsing";
import {
  rankSources,
  safeSource,
  searchContacts,
} from "../../../../../server/contactDiscovery";
import { contactStats } from "../../../../../shared/contactEvidence";
const base = "https://demo.example/contacto",
  time = "2026-11-01";
afterEach(() => {
  vi.unstubAllGlobals();
});
it("accepts explicitly labeled international WhatsApp text; rejects scripts, regular numbers, and sharing actions", () => {
  const data = parseBusinessPage(
    '<script>WhatsApp +51999999999</script><div>Tel: +51912222222</div><p>WhatsApp al (+51) 900 111 222</p><a href="https://api.whatsapp.com/send?text=hola">share</a>',
    base,
    time,
  );
  expect(data.whatsapp).toEqual([{ value: "+51900111222", url: base }]);
  expect(data.people).toHaveLength(0);
});
it("lists public sourcing links, does not follow non-business or cross-domain paths", () => {
  const page =
    '<a href="/pages/proveedores">supplier</a><a href="/login">X</a><a href="https://foreign.example/team">X</a><a href="https://instagram.com/acme">IG</a><a href="/catalogo.pdf">Cat</a><a href="https://facebook.com/sharer/sharer.php?u=aaa">share</a>';
  const standard = parseBusinessPage(page, base, time);
  const deep = parseBusinessPage(page, base, time, undefined, undefined, true);
  expect(standard.pages).toEqual([]);
  expect(deep.pages).toEqual(["https://demo.example/pages/proveedores"]);
  expect(deep.links.map((x) => x.label)).toEqual([
    "官网列出的 Instagram",
    "公开 PDF",
  ]);
});
it("identifies multilingual purchase roles without attributing company contacts", () => {
  for (const job of [
    "Jefe de Compras",
    "Compradora Internacional",
    "Category Manager",
    "Gerente de Suprimentos",
    "Head of Procurement",
  ]) {
    const data = parseBusinessPage(
      "<h2>Julia Silva</h2><p>" +
        job +
        '</p><a href="mailto:compras@demo.example">compras@demo.example</a>',
      base,
      time,
    );
    expect(data.people[0]?.title).toBe(job);
    expect(data.people[0]?.email).toBeUndefined();
    expect(
      contactStats({ ...data, sites: [base], notice: "", at: time, failed: 0 })
        .buyers,
    ).toBe(true);
  }
});
it("search snippets remain unverified links, unrelated companies and dangerous links are omitted", () => {
  for (const url of [
    "javascript:alert(1)",
    "http://example.com",
    "https://localhost/",
    "https://127.0.0.1/",
    "https://demo.example/login",
    "https://a:b@demo.example/",
  ])
    expect(safeSource(url)).toBeUndefined();
  const rows = rankSources(
    [
      {
        title: "Julia Silva - Acme Group",
        url: "https://pe.linkedin.com/in/julia?utm_source=example",
        content: "Jefe de compras",
      },
      { title: "Other Firm", url: "https://other.example/" },
    ],
    "Acme Group",
  );
  expect(rows).toEqual([
    {
      label: "Julia Silva · 采购岗位线索 · LinkedIn",
      url: "https://pe.linkedin.com/in/julia",
    },
  ]);
});
it("only uses keyless public terms, never sends CRM tokens or inferred addresses", async () => {
  const spy = vi.fn(async () =>
    Response.json({
      results: [{ url: "https://acme.example/contact", title: "Acme Group" }],
    }),
  );
  vi.stubGlobal("fetch", spy);
  const r = await searchContacts("Acme Group", "PE");
  expect(r.searchStatus).toBe("complete");
  expect(r.leads).toHaveLength(1);
  expect(spy).toHaveBeenCalledTimes(2);
  expect(spy).toHaveBeenCalledWith(
    "https://api.tavily.com/search",
    expect.objectContaining({
      headers: {
        "Content-Type": "application/json",
        "X-Tavily-Access-Mode": "keyless",
      },
    }),
  );
  expect((await searchContacts("hello@acme.example", "PE")).searchStatus).toBe(
    "noIdentity",
  );
  expect(spy).toHaveBeenCalledTimes(2);
});
it("honours a free search rate limit and pauses subsequent requests", async () => {
  const spy = vi.fn(
    async () =>
      new Response("", { status: 429, headers: { "Retry-After": "90" } }),
  );
  vi.stubGlobal("fetch", spy);
  expect((await searchContacts("Acme", "GB")).searchStatus).toBe("limited");
  expect((await searchContacts("Second Firm", "GB")).searchStatus).toBe(
    "limited",
  );
  expect(spy).toHaveBeenCalledTimes(1);
});
