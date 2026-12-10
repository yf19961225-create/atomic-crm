import { daysBetween, shanghaiDay } from "../shared/displayFormat";

/** Order statuses meaning the goods have reached the customer. */
export const deliveredOrderStatuses = [
  "shipped",
  "awaiting_payment",
  "completed",
];

export type OrderDeliveryState =
  | { kind: "delivered"; actual: string | null; lateDays: number }
  | { kind: "planned"; expected: string; overdueDays: number }
  | { kind: "none" };

/**
 * Reads an order's delivery dates (expected vs actual, Shanghai business days)
 * into what the list shows: delivered on a day (and how late), planned
 * (and how overdue), or no date yet.
 */
export function orderDeliveryState(
  record: Record<string, unknown>,
  today: string,
): OrderDeliveryState {
  const expected = shanghaiDay(record.expected_delivery_at);
  const actual = shanghaiDay(record.actual_delivery_at);
  if (actual || deliveredOrderStatuses.includes(String(record.status)))
    return {
      kind: "delivered",
      actual,
      lateDays:
        expected && actual ? Math.max(0, daysBetween(expected, actual)) : 0,
    };
  if (!expected) return { kind: "none" };
  const closed = ["cancelled", "voided"].includes(String(record.status));
  return {
    kind: "planned",
    expected,
    overdueDays: closed ? 0 : Math.max(0, daysBetween(expected, today)),
  };
}
