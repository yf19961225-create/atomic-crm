import type { RaRecord } from "ra-core";
import { balanceDueDay } from "../orders/creditTerms";
import { daysBetween, shanghaiDay } from "../shared/displayFormat";

const closedStatuses = new Set(["voided", "cancelled"]);
/** Days ahead that count as "due soon". */
export const DUE_SOON_DAYS = 30;

export type ReceivableRow = {
  id: string;
  order: RaRecord;
  customer: string;
  email: string;
  currency: string;
  /** Deposit while the deposit is still short, otherwise the balance. */
  part: "deposit" | "balance";
  outstanding: number;
  received: number;
  dueDay: string | null;
  /** Negative when overdue; null without a due date. */
  daysLeft: number | null;
};

const text = (value: unknown) => (value == null ? "" : String(value));

/** One row per open order, soonest (or most overdue) first. */
export function receivableRows(orders: RaRecord[], today: string) {
  const rows: ReceivableRow[] = [];
  for (const order of orders) {
    const remaining = Number(order.remaining_amount);
    if (
      !(remaining > 0) ||
      order.archived_at ||
      closedStatuses.has(text(order.status))
    )
      continue;
    const depositShort = Number(order.deposit_remaining) > 0;
    const dueDay = depositShort
      ? (shanghaiDay(order.deposit_due_at) ?? shanghaiDay(order.due_at))
      : balanceDueDay(order);
    const buyer = (order.counterparty_snapshot ?? {}) as Record<
      string,
      unknown
    >;
    rows.push({
      id: text(order.id),
      order,
      customer: text(buyer.name) || "—",
      email: text(buyer.email),
      currency: text(order.currency),
      part: depositShort ? "deposit" : "balance",
      outstanding: remaining,
      received: Number(order.received_amount) || 0,
      dueDay,
      daysLeft: dueDay ? daysBetween(today, dueDay) : null,
    });
  }
  // Rows without a due date go last.
  const key = (row: ReceivableRow) => row.daysLeft ?? Number.MAX_SAFE_INTEGER;
  return rows.sort((a, b) => key(a) - key(b));
}

export type ReceivableFilter = "" | "overdue" | "soon";

export function filterReceivables(
  rows: ReceivableRow[],
  filter: ReceivableFilter,
) {
  if (filter === "overdue")
    return rows.filter((row) => row.daysLeft !== null && row.daysLeft < 0);
  if (filter === "soon")
    return rows.filter(
      (row) =>
        row.daysLeft !== null &&
        row.daysLeft >= 0 &&
        row.daysLeft <= DUE_SOON_DAYS,
    );
  return rows;
}

/** Sum per currency; currencies are never added together. */
export function sumByCurrency(
  rows: Array<{ currency: string; amount: number }>,
) {
  const sums = new Map<string, number>();
  for (const row of rows)
    sums.set(row.currency, (sums.get(row.currency) ?? 0) + row.amount);
  return [...sums].map(([currency, amount]) => ({ currency, amount }));
}

/** mailto: link with an English payment reminder the user reviews first. */
export function reminderMailto(row: ReceivableRow, amountText: string) {
  const number = text(row.order.document_number);
  const what = row.part === "deposit" ? "deposit" : "balance payment";
  const subject = `Payment reminder - ${number}`;
  const body = [
    "Dear customer,",
    "",
    `This is a friendly reminder that the ${what} of ${amountText} for order ${number}` +
      (row.dueDay ? ` was due on ${row.dueDay}.` : " is still open."),
    "Could you please let us know when the payment will be arranged?",
    "",
    "Thank you and best regards,",
    "ROMIKU",
  ].join("\n");
  return `mailto:${encodeURIComponent(row.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
