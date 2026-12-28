import { linkType, safeSource } from "./contactDiscovery.js";
import { companySlug, type EvidenceLink } from "../shared/contactEvidence.js";
import type { Lead, Channel } from "../shared/contactEvidence.js";
const entities: Record<string, string> = {
  amp: "&",
  nbsp: " ",
  quot: '"',
  apos: "'",
  aacute: "á",
  eacute: "é",
  iacute: "í",
  oacute: "ó",
  uacute: "ú",
  ntilde: "ñ",
  uuml: "ü",
};
function decode(s: string) {
  return s
    .replace(/&(#x[\da-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (raw, key: string) => {
      if (key[0] !== "#") return entities[key] ?? raw;
      const code = Number(key.slice(1).replace(/^x/i, "0x"));
      return code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
function visible(html: string) {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(
      /<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1>/gi,
      " ",
    );
}
const text = (s: string) => decode(s.replace(/<[^>]{0,8192}>/g, " "));
const contactPath =
  /^\/(?:pages\/)?(?:contact(?:o|enos|-us)?|contacto-[\w-]+|about(?:-us)?|nosotros|quienes-somos|(?:our-)?team|equipo|directorio|management|leadership)\/?$/i;
const emailPattern = /^[a-z0-9._%+-]{1,64}@[a-z0-9.-]{1,100}\.[a-z]{2,12}$/i;
const inbox =
  /^(?:info|contacto?|ventas|servicioalcliente|atencionalcliente|consultas|sales|support|hola|customerservice|compras|purchasing|procurement|exportaciones|comercial)@/i;
const buyingJob =
  /^(?:(?:Jefe|Jefa|Encargad[oa]|Director[a]?|Gerente|Coordinador[a]?|Líder|Responsable|Analista|Asistente|Especialista) (?:de |del |da |d[ae]s )?(?:Compras|Importaciones|Abastecimiento|Suprimentos|Categor[ií]a|Producto|Comercio Exterior|Compras Internacionales)|(?:Senior |Global |Junior |International |Group )?(?:Buyer|Category (?:Buyer|Manager)|Procurement (?:Head|Lead|Specialist)|Sourcing (?:Director|Manager)|Import Manager)|Comprador[a]?(?: Internacional)?|(?:Head|Director|VP) of (?:Procurement|Purchasing|Sourcing|Buying)|采购(?:经理|主管|负责人)|品类经理)(?: [-–] [\p{L} ]{2,32})?$/iu;
const job =
  /^(?:(?:Chief (?:Executive|Purchasing|Procurement|Commercial) Officer|CEO|Founder|Owner|Fundador[a]?|Presidente)|(?:(?:Deputy|International|Regional|National|Senior|Key|Director|Head|VP|Manager|Gerente|de|of|General|Commercial|Comercial|Compras|Abastecimiento|Sales|Business|Development|Account|Sourcing|Purchasing|Procurement) ){1,6}(?:General|Director|Manager|Compras|Comercial|Abastecimiento|Purchasing|Procurement|Sourcing))(?: [-–] [\p{L} ]{2,30})?$/iu;
const namePattern =
  /^\p{Lu}[\p{L}'’-]{1,26}(?: (?:de |del |la )?\p{Lu}[\p{L}'’-]{1,26}){1,4}$/u;
function wa(url: URL) {
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    return "";
  const phone =
    url.host === "wa.me"
      ? url.pathname.slice(1).replace(/\/$/, "")
      : ["api.whatsapp.com", "web.whatsapp.com", "www.whatsapp.com"].includes(
            url.host,
          ) && /^\/send\/?$/.test(url.pathname)
        ? url.searchParams.get("phone")
        : "";
  return phone && /^\+?[1-9]\d{7,14}$/.test(phone.trim())
    ? "+" + phone.replace(/\D/g, "")
    : "";
}
export function parseBusinessPage(
  html: string,
  url: string,
  observed: string,
  review?: Lead,
  registry?: Lead,
  deep = false,
) {
  const clean = visible(html),
    pages = new Set<string>(),
    base = new URL(url),
    backup: Channel[] = [],
    whatsapp: Channel[] = [],
    people: Lead[] = [];
  const links: EvidenceLink[] = [];
  const readable = text(clean);
  const pathFilter =
    /^\/(?:[a-z]{2}\/)?(?:(?:pages|es|en|pt|company|institucional)\/)?(?:[a-z0-9-]*(?:contact|about|equipo|proveedor|compras|attencion|atencion|servicio-al-cliente|mayorista|distribuidor|nosotros|nosso|empresa|directorio|leadership|management|team|supplier|suporte|ajuda|ayuda|atendimento|fale-conosco|atacado|wholesale|stockist|purchas|sourcing|procurement|catalogo|preguntas-frecuentes|whatsapp)[a-z0-9-]*)\/?$/i;
  // Only examine public, attributed contact links. Neither scripts nor arbitrary numbers are evidence.
  for (const m of clean.matchAll(
    /<a\b[^>]{0,1600}?\shref\s*=\s*["']([^"']{1,512})["']/gi,
  )) {
    try {
      const link = new URL(decode(m[1]), base);
      if (link.username || link.password) continue;
      if (
        link.origin === base.origin &&
        (contactPath.test(link.pathname) ||
          (deep &&
            pathFilter.test(link.pathname) &&
            link.pathname.length < 100))
      )
        pages.add(link.origin + link.pathname);
      const label = linkType(link);
      if (
        label &&
        safeSource(link.href) &&
        link.pathname.length > 1 &&
        (label === "公开 PDF"
          ? link.origin === base.origin &&
            /cat[aá]log|proveedor|distribui|supplier|feria|contact/i.test(
              link.pathname,
            )
          : !/^\/(?:p|reel|posts|groups|watch|events|in|stories|share|intent|sharer|plugins|dialog)(?:\/|$)/i.test(
              link.pathname,
            ))
      ) {
        links.push({
          label: label === "公开 PDF" ? label : "官网列出的 " + label,
          url: link.origin + link.pathname,
          source: url,
        });
      }
      const number = wa(link);
      if (number) whatsapp.push({ value: number, url });
      if (
        link.protocol === "mailto:" &&
        emailPattern.test(link.pathname) &&
        inbox.test(link.pathname)
      )
        backup.push({ value: link.pathname, url });
    } catch {
      /* Invalid links are ignored. */
    }
  }
  // A plain telephone number or a chat icon alone is never a WhatsApp channel.
  for (const m of readable.matchAll(
    /\bwhats\s*app(?: business)?\s*(?:(?:al|at|no\.?|número)\s*)?[:：-]?\s*\(?\+([1-9]\d{0,2}(?:[ ()-]{0,3}\d){7,14})(?![ ()-]*\d)/gi,
  )) {
    const value = "+" + m[1].replace(/\D/g, "");
    if (!whatsapp.some((x) => x.value === value)) whatsapp.push({ value, url });
  }
  if (
    /<form\b/i.test(clean) &&
    /contact|fale-conosco/i.test(base.pathname) &&
    /message|mensaje|mensagem|comment/i.test(readable)
  )
    links.push({ label: "官网联系表单", url });
  for (const m of readable.matchAll(
    /\b[a-z0-9._%+-]{1,64}@[a-z0-9.-]{1,100}\.[a-z]{2,12}\b/gi,
  )) {
    if (inbox.test(m[0]) && !backup.some((x) => x.value === m[0]))
      backup.push({ value: m[0], url });
  }
  const parts = clean
    .split(/<[^>]{1,8192}>/g)
    .map(decode)
    .filter(Boolean);
  for (let i = 1; i < parts.length; i++) {
    const title = parts[i],
      name = parts[i - 1];
    if (
      title.length > 84 ||
      name.length > 90 ||
      (!job.test(title) && !buyingJob.test(title)) ||
      !namePattern.test(name) ||
      job.test(name) ||
      buyingJob.test(name) ||
      /^(?:Our |Contact |Sales |Team |About |Meet |Customer |Home |LinkedIn|Starbrands Group$)/i.test(
        name,
      )
    )
      continue;
    const lead: Lead = { name, title, url, observed };
    // A second independently reviewed role must still match this exact official listing.
    const age = review
      ? Date.parse(observed) - Date.parse(review.observed)
      : NaN;
    const match =
      registry &&
      registry.url.startsWith("https://www.datosperu.org/empresa-") &&
      companySlug(registry.name) === companySlug(name) &&
      companySlug(registry.title) === companySlug(title) &&
      registry.observed === observed &&
      new URL(registry.url).hostname !== base.hostname;
    if (match) {
      lead.second = registry.url;
      lead.checked = registry.observed;
    } else if (
      review?.second &&
      review.name === name &&
      review.title === title &&
      review.url === url &&
      age >= 0 &&
      age < 90 * 86400000 &&
      new URL(review.second).hostname !== base.hostname
    ) {
      lead.second = review.second;
      lead.checked = review.observed;
    }
    if (lead.second) {
      const mail = parts[i + 1] ?? "",
        domain = base.hostname.replace(/^www\./, "");
      if (
        (match || review?.email === mail) &&
        emailPattern.test(mail) &&
        !inbox.test(mail) &&
        mail.split("@")[1].toLowerCase() === domain &&
        clean.includes('href="mailto:' + mail + '"') &&
        parts.filter((x) => x === mail).length === 1
      )
        lead.email = mail;
      const label = parts[i + (mail === lead.email ? 2 : 1)] ?? "";
      const number = "+" + label.replace(/\D/g, "");
      if (
        /^WhatsApp[: +0-9()-]+$/i.test(label) &&
        (match || review?.whatsapp === number) &&
        whatsapp.filter((c) => c.value === number).length === 1
      )
        lead.whatsapp = number;
    }
    people.push(lead);
  }
  return {
    links,
    pages: [...pages].sort(
      (a, b) =>
        Number(/team|equipo|management/.test(b)) -
        Number(/team|equipo|management/.test(a)),
    ),
    people,
    backup,
    whatsapp,
  };
}
export function britishMatch(html: string, name: string, postcode: string) {
  const norm = (v: string) =>
    v
      .toUpperCase()
      .replace(/\bLIMITED\b/g, "LTD")
      .replace(/\s/g, "");
  if (!postcode.trim() || !name.trim()) return;
  const records = [];
  for (const m of html.matchAll(/<li class="type-company">([\s\S]*?)<\/li>/g)) {
    const link = m[1].match(
      /href="\/company\/([A-Z0-9]{8})"[^>]*>([\s\S]*?)<\/a>/,
    );
    if (
      link &&
      norm(text(link[2])) === norm(name) &&
      norm(text(m[1])).endsWith(norm(postcode))
    )
      records.push(link[1]);
  }
  return records.length === 1 ? records[0] : undefined;
}
export function officers(
  html: string,
  name: string,
  url: string,
  observed: string,
) {
  const result: Lead[] = [];
  if (
    text(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "")
      .toUpperCase()
      .replace(/\bLIMITED\b/g, "LTD") !==
    name.toUpperCase().replace(/\bLIMITED\b/g, "LTD")
  )
    return result;
  for (const m of html.matchAll(
    /id="officer-name-(\d+)">([\s\S]*?)<\/span>/g,
  )) {
    const i = m[1],
      role = html
        .match(new RegExp('id="officer-role-' + i + '"[^>]*>([^<]+)<'))?.[1]
        .trim();
    if (
      role !== "Director" ||
      !new RegExp(
        'id="officer-status-tag-' + i + '"[^>]*>\\s*Active\\s*<',
      ).test(html)
    )
      continue;
    const person = text(m[2]);
    if (person && person.length <= 100)
      result.push({ name: person, title: role, url, observed });
  }
  return result;
}
export function peruManager(
  html: string,
  ruc: string,
  url: string,
  observed: string,
) {
  const title = text(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  if (title.match(/RUC (\d+)/)?.[1] !== ruc) return [];
  for (const row of visible(html).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = Array.from(
      row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi),
      (m) => text(m[1]),
    );
    const name = cells[0]?.replace(/ \d+ empresas?$/i, "");
    if (cells[1] === "GERENTE GENERAL" && name && namePattern.test(name))
      return [{ name, title: cells[1], url, observed }];
  }
  return [];
}
