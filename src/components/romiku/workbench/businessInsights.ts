import type { RaRecord } from "ra-core";
import { balanceDue } from "../orders/creditTerms";
import { daysBetween, shanghaiDay } from "../shared/displayFormat";

/** Orders whose goods are committed but not yet delivered. */
export const inTransitStatuses = [
  "confirmed",
  "in_production",
  "ready_to_ship",
];
const closedStatuses = ["voided", "cancelled"];

export type CurrencyAmounts = Record<string, number>;

const add = (sums: CurrencyAmounts, currency: unknown, amount: number) => ({
  ...sums,
  [String(currency || "—")]: (sums[String(currency || "—")] ?? 0) + amount,
});

export function inTransitAmounts(orders: RaRecord[]) {
  return orders
    .filter((o) => inTransitStatuses.includes(String(o.status)))
    .reduce<CurrencyAmounts>(
      (sums, o) => add(sums, o.currency, Number(o.total) || 0),
      {},
    );
}

/**
 * Date the unpaid balance is due: credit term after delivery, else the balance
 * due date, else the general one. Credit orders not yet delivered are not due.
 */
const dueDayOf = (order: RaRecord) => {
  const due = balanceDue(order);
  if (due.kind === "after_delivery") return null;
  return due.day ?? shanghaiDay(order.deposit_due_at);
};

export type AgingBucket = { current: number; within30: number; over30: number };

/**
 * Receivables by currency (never added across currencies), split into not yet
 * due (or no due date), up to 30 days overdue, and more than 30 days overdue.
 */
export function receivablesAging(orders: RaRecord[], today: string) {
  const result: Record<string, AgingBucket> = {};
  for (const order of orders) {
    const remaining = Number(order.remaining_amount);
    if (
      !(remaining > 0) ||
      order.archived_at ||
      closedStatuses.includes(String(order.status))
    )
      continue;
    const currency = String(order.currency || "—");
    const bucket = (result[currency] ??= {
      current: 0,
      within30: 0,
      over30: 0,
    });
    const due = dueDayOf(order);
    const late = due ? daysBetween(due, today) : 0;
    if (late <= 0) bucket.current += remaining;
    else if (late <= 30) bucket.within30 += remaining;
    else bucket.over30 += remaining;
  }
  return result;
}

const salesStatuses = new Set([
  ...inTransitStatuses,
  "shipped",
  "awaiting_payment",
  "completed",
]);

export function monthlySales(
  orders: RaRecord[],
  history: RaRecord[],
  today: string,
) {
  const months = Array.from({ length: 6 }, (_, index) =>
    monthStart(today, index - 5).slice(0, 7),
  );
  const firstSale = new Map<string, string>();
  const migrated = new Set<string>();
  for (const event of history) {
    if (event.resource_type !== "order" || !salesStatuses.has(event.to_status))
      continue;
    const id = String(event.resource_id);
    // A migration snapshot is not the date an older sale took place.
    if (event.change_source === "migration") {
      migrated.add(id);
      continue;
    }
    const day = shanghaiDay(event.changed_at);
    if (day && day < (firstSale.get(id) ?? "9999-12-31"))
      firstSale.set(id, day);
  }
  let newOrders = 0;
  const byCurrency = new Map<string, number[]>();
  for (const order of orders) {
    if (order.archived_at || !salesStatuses.has(order.status)) continue;
    const created = shanghaiDay(order.created_at);
    if (created && created <= today && created.startsWith(months[5]))
      newOrders++;
    const id = String(order.id);
    const date =
      (!migrated.has(id) ? firstSale.get(id) : undefined) ??
      shanghaiDay(order.document_date) ??
      created;
    if (!date || date > today) continue;
    const index = months.indexOf(date.slice(0, 7));
    if (index < 0) continue;
    const currency = String(order.currency || "—");
    const cents = byCurrency.get(currency) ?? months.map(() => 0);
    cents[index] += Math.round(Number(order.total || 0) * 100);
    byCurrency.set(currency, cents);
  }
  const series = Array.from(byCurrency, ([currency, cents]) => ({
    currency,
    values: cents.map((value) => value / 100),
  })).sort((a, b) => a.currency.localeCompare(b.currency));
  return { months, series, newOrders };
}
export function monthComparison(current: number, previous: number) {
  if (previous <= 0) return current > 0 ? "上月无销售额" : "与上月持平";
  const pct = ((current - previous) / previous) * 100;
  if (pct === 0) return "与上月持平";
  return `较上月 ${pct > 0 ? "+" : "−"}${Math.abs(pct).toFixed(1)}%`;
}

/** First day of the month `offset` months from `today` (YYYY-MM-DD). */
export function monthStart(today: string, offset = 0) {
  const [y, m] = today.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1 + offset, 1));
  return date.toISOString().slice(0, 10);
}

export function daysAgo(today: string, days: number) {
  const [y, m, d] = today.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10);
}
