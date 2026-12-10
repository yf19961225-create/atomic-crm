/** Lines below this gross margin are flagged on the quote page. */
export const LOW_MARGIN_PERCENT = 15;

export type ReferenceCost = { cost: number; currency: string };

/**
 * Converts a purchase cost into the quote currency. Only CNY<->USD is
 * converted, with the quote's own USD/CNY rate; anything else returns null
 * (margin unknown rather than wrong).
 */
export function costInQuoteCurrency(
  cost: ReferenceCost,
  quoteCurrency: string,
  usdCnyRate: unknown,
): number | null {
  if (cost.currency === quoteCurrency) return cost.cost;
  const rate = Number(usdCnyRate);
  if (!Number.isFinite(rate) || rate <= 0) return null;
  if (cost.currency === "CNY" && quoteCurrency === "USD")
    return cost.cost / rate;
  if (cost.currency === "USD" && quoteCurrency === "CNY")
    return cost.cost * rate;
  return null;
}

/** Gross margin in percent of the selling price, or null when unknown. */
export function marginPercent(unitPrice: unknown, unitCost: number | null) {
  const price = Number(unitPrice);
  if (unitCost === null || !Number.isFinite(price) || price <= 0) return null;
  return ((price - unitCost) / price) * 100;
}

/** "Name V2" -> "Name V3"; "Name" -> "Name V2". */
export function nextVersionName(name: unknown) {
  const text = String(name ?? "").trim();
  const match = /^(.*?)\s*V(\d+)$/i.exec(text);
  if (match) return `${match[1]} V${Number(match[2]) + 1}`.trim();
  return text ? `${text} V2` : "V2";
}
