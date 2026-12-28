export type ApolloPerson = {
  name: string;
  title: string;
  company: string;
  source: string;
  emailHint?: string;
  sourceStatus?: string;
};
export type ApolloRow = {
  id: string;
  name: string;
  domain: string;
  reviewDomain?: string;
  note?: string;
  candidate?: ApolloPerson;
  previous?: {
    named: boolean;
    buyer: boolean;
    email: boolean;
    whatsapp: boolean;
  };
};
export type ApolloAudit = {
  date: string;
  rows: ApolloRow[];
  available: boolean;
};
export const apolloTitles = [
  "compras",
  "procurement",
  "buyer",
  "purchasing",
  "sourcing",
  "abastecimiento",
  "importaciones",
  "category manager",
  "comprador",
  "owner",
  "founder",
  "CEO",
  "managing director",
  "gerente general",
  "propietario",
  "fundador",
  "dueño",
  "chief executive officer",
  "director general",
  "head of buying",
  "import manager",
  "buying manager",
  "merchandising manager",
];
export function domainOf(value: string) {
  if (!value || /[@\s?#]/.test(value)) return "";
  try {
    const u = new URL(value.includes("://") ? value : "https://" + value);
    const host = u.hostname.replace(/^www\./, "");
    return /^(https?):$/.test(u.protocol) &&
      !u.port &&
      /^(?:[a-z0-9-]+\.)+[a-z]{2,30}$/.test(host) &&
      !/(^|\.)(gmail\.com|outlook\.com|facebook\.com|instagram\.com|linkedin\.com|yahoo\.com|whatsapp\.com|wa\.me|hotmail\.com)$/.test(
        host,
      )
      ? host
      : "";
  } catch {
    return "";
  }
}
export function apolloGroup(title: string) {
  if (
    /assistant|intern\b|asistente|practicante|product owner|account owner|project owner|project lead|analyst|analista|recruit|sales|educator/i.test(
      title,
    )
  )
    return "";
  if (
    /compras|procurement|buyer|purchasing|sourcing|abastecimiento|importaci[oó]n|importaciones|imports?\b|category manager|comprador|buying|merchandising manager/i.test(
      title,
    )
  )
    return "采购 / 进口";
  return /\b(owner|founder|ceo|managing director|general manager|gerente general|propietari[oa]|fundador[a]?|dueñ[oa]|chief executive officer|director general)\b/i.test(
    title,
  )
    ? "经营管理"
    : "";
}
