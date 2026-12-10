import type { RaRecord } from "ra-core";
import { shanghaiDay } from "../shared/displayFormat";

/** Days without any quote, PI or order after which the header warns. */
export const IDLE_WARN_DAYS = 30;
const closedOrders = new Set(["cancelled", "voided"]);

/** Open balance per currency over a customer's live orders. */
export function customerReceivables(orders: RaRecord[]) {
  const sums = new Map<string, number>();
  for (const order of orders) {
    if (order.archived_at || closedOrders.has(String(order.status))) continue;
    const remaining = Number(order.remaining_amount);
    if (!(remaining > 0)) continue;
    const currency = String(order.currency || "");
    sums.set(currency, (sums.get(currency) ?? 0) + remaining);
  }
  return [...sums].map(([currency, amount]) => ({ currency, amount }));
}

/** Latest business day among the given documents' dates, or null. */
export function lastActivityDay(dates: unknown[]) {
  return (
    dates
      .map(shanghaiDay)
      .filter((day): day is string => !!day)
      .sort()
      .at(-1) ?? null
  );
}
