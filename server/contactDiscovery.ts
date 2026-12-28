import {
  companySlug,
  type EvidenceLink,
  type WebState,
} from "../shared/contactEvidence.js";

// Only public business terms go to keyless search. Result URLs are for review, never fetched server-side.
let pauseUntil = 0;
export function linkType(url: URL) {
  const host = url.hostname.replace(/^www\./, "");
  if (/(^|\.)linkedin\.com$/.test(host)) return "LinkedIn";
  if (/(^|\.)facebook\.com$/.test(host)) return "Facebook";
  if (/(^|\.)instagram\.com$/.test(host)) return "Instagram";
  if (/\.pdf$/i.test(url.pathname)) return "公开 PDF";
  return "";
}
export function safeSource(raw: string) {
  try {
    const u = new URL(raw);
    if (
      u.protocol !== "https:" ||
      u.port ||
      u.username ||
      u.password ||
      u.href.length > 550 ||
      !/^([a-z0-9-]+\.)+[a-z]{2,20}$/i.test(u.hostname) ||
      /\.(local|internal|localhost)$/.test(u.hostname) ||
      /\/(?:login|oauth|share|sharer|intent|redirect|signup|auth|dialog)(?:\b|\/)/i.test(
        u.pathname,
      )
    )
      return;
    u.hash = "";
    for (const k of [...u.searchParams.keys()])
      if (/^(utm_|fbclid|gclid|token|email|session)/i.test(k))
        u.searchParams.delete(k);
    return u;
  } catch {
    return;
  }
}
export function rankSources(rows: unknown, company: string) {
  const tokens = companySlug(company)
    .split("-")
    .filter(
      (t) =>
        t.length >= 3 &&
        !/^(the|ltd|sas|sac|peru|group|nail|nails|limited|sacs|company|corporacion|distribuidora|colombia|com|beauty|cosmeticos|perú|supply|international|industria|spa)$/.test(
          t,
        ),
    );
  const out: EvidenceLink[] = [];
  if (!Array.isArray(rows) || !tokens.length) return out;
  for (const row of rows) {
    const u = safeSource(String(row?.url));
    if (!u) continue;
    const hay = companySlug(
      [
        u.hostname,
        row?.title,
        typeof row?.content === "string" ? row.content.slice(0, 1400) : "",
      ].join(" "),
    );
    if (!tokens.some((t) => hay.includes(t))) continue;
    const topic =
      /purchas|procurement|abastecimiento|category manager|compras|sourcing|buyer|comprador|importaciones/i.test(
        hay.replace(/-/g, " "),
      )
        ? "采购岗位线索"
        : "企业线索";
    const person =
      linkType(u) === "LinkedIn" &&
      u.pathname.startsWith("/in/") &&
      typeof row.title === "string"
        ? row.title.split(/ [–—|-] /)[0].trim()
        : "";
    const hint =
      /^\p{Lu}[\p{L}'’-]{1,30}(?: (?:de |del |la )?\p{Lu}[\p{L}'’-]{1,30}){1,4}$/u.test(
        person,
      )
        ? person + " · "
        : "";
    out.push({
      label: hint + topic + " · " + (linkType(u) || u.hostname),
      url: u.href,
    });
  }
  return out;
}
async function freeSearch(query: string, company: string) {
  const response = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Tavily-Access-Mode": "keyless",
    },
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(7200),
    body: JSON.stringify({
      query,
      search_depth: "basic",
      max_results: 7,
      include_answer: false,
      include_raw_content: false,
    }),
  });
  if ([429, 432].includes(response.status)) {
    const retry = response.headers.get("retry-after");
    const ms =
      retry && /^\d+$/.test(retry)
        ? Number(retry) * 1000
        : Date.parse(retry || "") - Date.now();
    pauseUntil = Date.now() + Math.max(60000, ms || 900000);
    throw Error("limit");
  }
  if (!response.ok) throw Error();
  const { results } = await response.json();
  if (!Array.isArray(results)) throw Error();
  return rankSources(results, company);
}
export async function searchContacts(
  raw: string,
  market: string,
  skip = false,
): Promise<{ leads: EvidenceLink[]; searchStatus: WebState }> {
  const name = raw
    .replace(/[^\p{L}\d&. '-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);
  const leads: EvidenceLink[] = [];
  if (name.length < 3 || /@|https?:|\d{7,}/i.test(raw))
    return { leads, searchStatus: "noIdentity" };
  if (skip || Date.now() < pauseUntil)
    return { leads, searchStatus: "limited" };
  const english = /GB|CA/.test(market),
    pt = market === "BR";
  const jobs = english
    ? "purchasing sourcing category buyer procurement manager"
    : pt
      ? "gerente compras suprimentos comprador"
      : "jefe de compras abastecimiento importaciones comprador";
  const where =
    (
      {
        PE: "Perú",
        CO: "Colombia",
        MX: "México",
        GB: "UK",
        CA: "Canada",
        CL: "Chile",
        EC: "Ecuador",
        BR: "Brasil",
      } as Record<string, string>
    )[market] || "";
  const start = '"' + name + '" ' + where;
  let done = 0;
  for (const query of [
    start + " " + jobs + " LinkedIn",
    start +
      " " +
      (english
        ? "contact supplier exhibitor catalog"
        : "contacto proveedor catálogo expositor") +
      " WhatsApp Instagram Facebook PDF",
  ]) {
    try {
      leads.push(...(await freeSearch(query, name)));
      done++;
    } catch {
      break;
    }
  }
  const unique = Array.from(
    new Map(leads.map((x) => [x.url, x])).values(),
  ).sort(
    (a, b) =>
      Number(b.label.includes("采购岗位")) -
      Number(a.label.includes("采购岗位")),
  );
  return {
    leads: unique.slice(0, 10),
    searchStatus:
      Date.now() < pauseUntil
        ? "limited"
        : done === 2
          ? "complete"
          : done
            ? "partial"
            : "unavailable",
  };
}
