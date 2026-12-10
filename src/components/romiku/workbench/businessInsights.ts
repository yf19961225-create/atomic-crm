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

export type SourceConversion = {
  label: string;
  leads: number | null;
  deals: number;
};

/**
 * Where recent orders came from: website inquiries, outbound development, or
 * neither (repeat customers / direct). `leads` is how many records of that
 * source were created in the same window.
 */
export function sourceConversion(
  orders: RaRecord[],
  inquiryLeads: number,
  outboundLeads: number,
): SourceConversion[] {
  const live = orders.filter((o) => !closedStatuses.includes(String(o.status)));
  const fromInquiry = live.filter((o) => o.source_website_inquiry_id).length;
  const fromOutbound = live.filter(
    (o) => !o.source_website_inquiry_id && o.outbound_company_id,
  ).length;
  return [
    { label: "网站询盘", leads: inquiryLeads, deals: fromInquiry },
    { label: "外贸开发", leads: outboundLeads, deals: fromOutbound },
    {
      label: "老客户 / 直接下单",
      leads: null,
      deals: live.length - fromInquiry - fromOutbound,
    },
  ];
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
