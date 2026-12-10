import { shanghaiDay } from "../shared/displayFormat";
import { deliveredOrderStatuses } from "./orderDelivery";

/** Longest accepted credit term, in days after delivery. */
export const MAX_CREDIT_DAYS = 365;

type OrderLike = Record<string, unknown>;

/**
 * Credit term in days after delivery, stored in terms_snapshot.credit_days.
 * Null when unset, zero or not a whole number in range.
 */
export function creditDays(order: OrderLike): number | null {
  const terms = (order.terms_snapshot ?? {}) as Record<string, unknown>;
  const raw = terms.credit_days;
  if (raw == null || String(raw).trim() === "") return null;
  const days = Number(raw);
  return Number.isInteger(days) && days > 0 && days <= MAX_CREDIT_DAYS
    ? days
    : null;
}

/** Throws a user-facing error when an entered credit term is invalid. */
export function validateCreditDays(raw: unknown) {
  if (raw == null || String(raw).trim() === "") return;
  const days = Number(String(raw).trim());
  if (!Number.isInteger(days) || days < 0 || days > MAX_CREDIT_DAYS)
    throw new Error(`账期必须是 0 到 ${MAX_CREDIT_DAYS} 之间的整数天数。`);
}

const addDays = (day: string, days: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

export type BalanceDue =
  /** A business day (YYYY-MM-DD) or null when no date is set. */
  | { kind: "date"; day: string | null; fromCredit: boolean }
  /** On credit terms and not delivered yet: nothing is due. */
  | { kind: "after_delivery"; days: number };

/**
 * When the order's balance is due. With a credit term, the balance falls due
 * that many days after the actual delivery day and is never due before the
 * goods are delivered. Without one, the balance due date applies, then the
 * planned collection date.
 */
export function balanceDue(order: OrderLike): BalanceDue {
  const days = creditDays(order);
  if (days) {
    const delivered = shanghaiDay(order.actual_delivery_at);
    if (delivered)
      return { kind: "date", day: addDays(delivered, days), fromCredit: true };
    if (!deliveredOrderStatuses.includes(String(order.status)))
      return { kind: "after_delivery", days };
  }
  return {
    kind: "date",
    day: shanghaiDay(order.balance_due_at) ?? shanghaiDay(order.due_at),
    fromCredit: false,
  };
}

/** The balance due day, or null when none applies yet. */
export const balanceDueDay = (order: OrderLike) => {
  const due = balanceDue(order);
  return due.kind === "date" ? due.day : null;
};
