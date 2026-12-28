import type { Research } from "../../../../../shared/publicResearch";
import { indexCompany, type Buyer } from "./archive";
export function prepareDiscovery(r: Research, archive: Buyer[]) {
  const byId = new Map(archive.map((b) => [b.summary.id, b]));
  return r.rows.map(({ id, name, website, country, city, finding }) => {
    const prior = byId.get(id);
    if (prior)
      return indexCompany({
        ...prior.summary,
        history: prior.history,
        lines: prior.lines,
        finding,
        website: website || prior.summary.website,
      });
    const trade = r.kind === "gb" || r.kind === "ca";
    return indexCompany({
      id,
      name,
      country,
      city,
      website,
      finding,
      tax: city || (r.kind === "gb" ? "Trader " + id.slice(3) : "身份待核实"),
      grade: "",
      score: null,
      angle: "",
      product: trade
        ? finding.label === "HS 330430"
          ? "美甲及足部护理制剂"
          : finding.label
        : "",
      role: trade ? "进口商" : "商家（待核实）",
      history: [],
      lines: [],
    });
  });
}
