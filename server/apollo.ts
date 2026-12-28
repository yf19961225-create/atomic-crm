import {
  apolloGroup,
  apolloTitles,
  domainOf,
  type ApolloPerson,
} from "../shared/apollo.js";
import { audit } from "./apolloAudit.js";
// Search only. Never call match, phone, export, save or any waterfall endpoint.
export async function apolloPreview(params: URLSearchParams) {
  if (
    process.env.VERCEL_ENV !== "production" &&
    process.env.VERCEL_ENV !== "preview"
  )
    throw new RangeError();
  const key = process.env.APOLLO_SEARCH_API_KEY?.trim();
  if (params.get("apollo") === "review") return { ...audit, available: !!key };
  const domain = params.get("domain") ?? "";
  if (
    params.get("apollo") !== "search" ||
    !domain ||
    domainOf(domain) !== domain ||
    domain.length > 180 ||
    params.getAll("domain").length !== 1
  )
    throw new RangeError();
  if (!key) return { status: "disabled" };
  const response = await fetch(
    "https://api.apollo.io/api/v1/mixed_people/api_search",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Api-Key": key,
        Accept: "application/json",
      },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(12500),
      body: JSON.stringify({
        q_organization_domains_list: [domain],
        person_titles: apolloTitles,
        page: 1,
        per_page: 50,
      }),
    },
  );
  if (!response.ok)
    return {
      status:
        response.status === 429
          ? "limited"
          : [401, 403].includes(response.status)
            ? "denied"
            : "error",
    };
  const data = await response.json();
  if (!Array.isArray(data?.people)) throw Error();
  const candidates: ApolloPerson[] = [];
  for (const p of data.people) {
    if (
      !p ||
      typeof p.id !== "string" ||
      !/^\w{8,60}$/.test(p.id) ||
      typeof p.title !== "string" ||
      !apolloGroup(p.title) ||
      typeof p.organization?.name !== "string" ||
      !p.organization.name.trim()
    )
      continue;
    const current = domainOf(
      String(p.organization.primary_domain || p.organization.website_url || ""),
    );
    if (current && current !== domain) continue;
    const name =
      typeof p.name === "string"
        ? p.name
        : [p.first_name, p.last_name ?? p.last_name_obfuscated]
            .filter((x) => typeof x === "string")
            .join(" ");
    if (!name.trim()) continue;
    candidates.push({
      name: name.slice(0, 100),
      title: p.title.slice(0, 140),
      company: p.organization.name.slice(0, 130),
      source: "https://app.apollo.io/#/people/" + p.id,
    });
  }
  candidates.sort(
    (a, b) =>
      Number(apolloGroup(a.title) !== "采购 / 进口") -
      Number(apolloGroup(b.title) !== "采购 / 进口"),
  );
  return { status: "ok", candidates: candidates.slice(0, 3) };
}
