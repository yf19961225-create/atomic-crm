import type { TradeReport } from "../../../../../shared/tradeSources";
import { indexCompany, type Buyer, type Company } from "./archive";

export function prepareReport(
  report: TradeReport,
  archive: Buyer[],
  discovery: boolean,
) {
  const old = new Map(archive.map((b) => [b.summary.id, b]));
  const { hs, fetchedAt } = report;
  const product = hs === "3304300000" ? "美甲及足部护理制剂" : "HS " + hs;
  function company(
    id: string,
    registered: string,
    trace: NonNullable<Company["trace"]>,
    lines: Company["lines"],
  ) {
    const latin = id.startsWith("PE:"),
      previous = old.get(id),
      a = previous?.summary;
    return indexCompany({
      id,
      country: latin ? "秘鲁" : "哥伦比亚",
      tax: a?.tax ?? (latin ? "RUC " : "NIT ") + id.slice(3),
      name: a?.name || registered,
      declared: registered,
      truncated: latin && registered.length >= 40,
      person: a?.person,
      clue: a?.clue,
      city: a?.city ?? "",
      grade: a?.grade ?? "",
      score: a?.score ?? null,
      angle: a?.angle ?? "",
      website: a?.website ?? "",
      role: a?.role || "进口商",
      product,
      history: previous?.history ?? [],
      lines,
      trace,
    });
  }
  const co = "year" in report;
  const period = co
    ? report.year + " 年 1–" + report.month + " 月"
    : report.from + " 至 " + report.to;
  const buyers = co
    ? report.companies.map((c) =>
        company(
          "CO:" + c.nit,
          c.name,
          {
            source: "DIAN",
            file: report.year,
            period,
            hs,
            fetchedAt,
            row: c.row,
            codes: c.codes,
          },
          [],
        ),
      )
    : report.companies.map((c) =>
        company(
          "PE:" + c.ruc,
          c.name,
          {
            source: "SUNAT",
            file: report.file,
            period,
            hs,
            fetchedAt,
            row: c.lines[0].row,
          },
          c.lines,
        ),
      );
  const fresh = buyers.filter((b) => !old.has(b.summary.id));
  // Only new tax identities for discovery. Customs retains the entire query.
  const results = discovery ? fresh : buyers;
  results.sort(
    (a, b) =>
      b.summary.china - a.summary.china ||
      b.summary.count - a.summary.count ||
      a.summary.name.localeCompare(b.summary.name),
  );
  return {
    co,
    period,
    hs,
    fetchedAt,
    results,
    known: buyers.length - fresh.length,
    total: buyers.length,
    file: co ? report.year : report.file,
  };
}
export type LiveResult = ReturnType<typeof prepareReport>;
