import { orderDeliveryDateLabel } from "./businessDate";

/** "CNY 7,370.00": thousands separators, always two decimals. */
export function formatMoney(currency: unknown, amount: unknown) {
  const value = Number(amount);
  const text = Number.isFinite(value)
    ? value.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    : "—";
  return currency ? `${String(currency)} ${text}` : text;
}

const dayNumber = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};

/** Whole days from `from` to `to` (YYYY-MM-DD strings). */
export const daysBetween = (from: string, to: string) =>
  Math.round(dayNumber(to) - dayNumber(from));

/** Today's business day in Shanghai, YYYY-MM-DD. */
export const shanghaiToday = (now = new Date()) =>
  orderDeliveryDateLabel(now.toISOString());

/** Shanghai business day of a stored timestamp/date, or null. */
export const shanghaiDay = (value: unknown) => {
  if (!value) return null;
  const day = orderDeliveryDateLabel(value);
  return day === "—" ? null : day;
};

/** "12-05" for display inside the current year, full date otherwise. */
export const shortDay = (day: string, today = shanghaiToday()) =>
  day.slice(0, 4) === today.slice(0, 4) ? day.slice(5) : day;
