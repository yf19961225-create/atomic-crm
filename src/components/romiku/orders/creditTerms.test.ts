import { describe, expect, test } from "vitest";
import { receivableRows } from "../payments/receivables";
import { receivablesAging } from "../workbench/businessInsights";
import { buildActions } from "../workbench/actions";
import { balanceDue, validateCreditDays } from "./creditTerms";

const creditOrder = (extra: Record<string, unknown> = {}) => ({
  id: "o1",
  status: "shipped",
  currency: "CNY",
  remaining_amount: 9180,
  deposit_remaining: 0,
  due_at: "2026-11-13T00:00:00+08:00",
  actual_delivery_at: "2026-12-10T10:00:00+08:00",
  terms_snapshot: { credit_days: "30" },
  ...extra,
});

describe("credit terms", () => {
  test("balance falls due the credit days after the actual delivery day", () => {
    expect(balanceDue(creditOrder())).toEqual({
      kind: "date",
      day: "2027-01-09",
      fromCredit: true,
    });
  });

  test("a credit order is not due before it is delivered", () => {
    const order = creditOrder({
      status: "in_production",
      actual_delivery_at: null,
    });
    expect(balanceDue(order)).toEqual({ kind: "after_delivery", days: 30 });
    expect(receivableRows([order], "2026-12-10")[0].dueDay).toBeNull();
  });

  test("a delivered credit order is not counted as overdue on the dashboard", () => {
    expect(receivablesAging([creditOrder()], "2026-12-10")).toEqual({
      CNY: { current: 9180, within30: 0, over30: 0 },
    });
    expect(receivablesAging([creditOrder()], "2027-01-20").CNY.within30).toBe(
      9180,
    );
  });

  test("orders without a credit term keep using the saved due dates", () => {
    const order = creditOrder({ terms_snapshot: {} });
    expect(balanceDue(order)).toMatchObject({ day: "2026-11-13" });
    expect(receivablesAging([order], "2026-12-10").CNY.within30).toBe(9180);
  });

  test("the balance reminder on the workbench uses the credit due day", () => {
    const actions = buildActions(
      { romiku_order_totals: [creditOrder()] },
      new Date("2026-12-10T12:00:00+08:00"),
    );
    const balance = actions.find((a) => a.group === "balance");
    expect(balance?.due_at).toBe("2027-01-09T00:00:00+08:00");
  });

  test("rejects a credit term that is not a whole number of days", () => {
    expect(() => validateCreditDays("abc")).toThrow("账期");
    expect(() => validateCreditDays("400")).toThrow("账期");
    expect(() => validateCreditDays("30")).not.toThrow();
    expect(() => validateCreditDays("")).not.toThrow();
  });
});
