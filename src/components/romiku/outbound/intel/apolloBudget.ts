export type Budget = {
  total: number;
  balance: number;
  cap: number;
  checked: string;
  renews: string;
  emails: number;
  phones: number;
  revision: number;
  now: string;
};
export type Change =
  | {
      action: "reserve";
      email_count: number;
      phone_count: number;
      confirmed: true;
    }
  | { action: "limit"; amount: number }
  | { action: "reconcile"; amount: number; confirmed: true };
export function quantity(text: string) {
  return /^\d{1,3}$/.test(text) ? Number(text) : NaN;
}
export function validBudget(b: Budget) {
  return (
    !!b &&
    [b.total, b.balance, b.cap, b.emails, b.phones, b.revision].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) &&
    b.revision > 0 &&
    b.cap <= 75 &&
    b.total > 0 &&
    b.total <= 80 &&
    b.balance <= b.total &&
    b.emails + b.phones * 8 <= b.balance &&
    [b.checked, b.renews, b.now].every((d) => Number.isFinite(Date.parse(d)))
  );
}
export function estimate(b: Budget, emails: number, phones: number) {
  const used = b.total - b.balance;
  const held = b.emails + 8 * b.phones;
  const expired = Date.parse(b.now) >= Date.parse(b.renews);
  const stale = expired || Date.parse(b.now) - Date.parse(b.checked) > 86400000;
  const left = Math.max(0, Math.min(b.balance, b.cap - used) - held);
  const cost = [emails, phones].every((n) => Number.isSafeInteger(n) && n >= 0)
    ? emails + 8 * phones
    : NaN;
  const error = stale
    ? "请先核对 Apollo 免费余额"
    : held
      ? "请先结算上次预留"
      : !Number.isFinite(cost)
        ? "请填写非负整数"
        : cost === 0
          ? "请输入本次需要解锁的数量"
          : cost > b.balance
            ? "免费余额不足"
            : cost > left
              ? "超过本月使用上限"
              : "";
  return { used, held, expired, stale, left, cost, error };
}
