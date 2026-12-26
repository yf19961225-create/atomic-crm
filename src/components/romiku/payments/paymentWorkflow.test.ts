import { expect, it } from "vitest";
import { paymentSummary } from "./paymentWorkflow";

it("credits an unplanned deposit against the balance while keeping agreed amounts and history intact", () => {
  const payments = [
    { kind: "deposit", amount: "9000.00", status: "active" },
    { kind: "balance", amount: "12000", status: "voided" },
  ];
  const history = structuredClone(payments);
  expect(paymentSummary(63570, 0, payments)).toMatchObject({
    expectedDeposit: 0,
    expectedBalance: 63570,
    depositReceived: 9000,
    totalReceived: 9000,
    depositRemaining: 0,
    balanceRemaining: 54570,
    outstanding: 54570,
    overpaid: 0,
  });
  expect(payments).toEqual(history);
});

it.each([
  // Deposit, balance and other receipts, followed by unpaid deposit, unpaid balance and overpayment.
  [0, 0, 0, 300, 700, 0],
  [100, 200, 25, 200, 475, 0],
  [350, 120.01, 50, 0, 479.99, 0],
  [0, 950, 0, 50, 0, 0],
  [0, 0, 1000, 0, 0, 0],
  [100, 880, 30, 0, 0, 10],
])(
  "splits remaining amounts for deposit %s, balance %s and other receipts %s",
  (deposit, balance, other, depositRemaining, balanceRemaining, overpaid) => {
    const result = paymentSummary(1000, 30, [
      { kind: "deposit", amount: deposit },
      { kind: "balance", amount: balance },
      { kind: "other", amount: other },
    ]);
    expect(result).toMatchObject({
      expectedBalance: 700,
      depositRemaining,
      balanceRemaining,
      overpaid,
    });
    expect(result.outstanding).toBeCloseTo(
      depositRemaining + balanceRemaining,
      2,
    );
  },
);
