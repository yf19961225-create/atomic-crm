import { describe, expect, it } from "vitest";
import { customerReceivables, lastActivityDay } from "./customerSummary";

describe("customerReceivables", () => {
  it("adds open balances per currency and ignores closed orders", () => {
    expect(
      customerReceivables([
        { id: 1, currency: "CNY", status: "shipped", remaining_amount: 100 },
        { id: 2, currency: "CNY", status: "completed", remaining_amount: 50 },
        { id: 3, currency: "USD", status: "confirmed", remaining_amount: 20 },
        { id: 4, currency: "CNY", status: "cancelled", remaining_amount: 999 },
        { id: 5, currency: "CNY", status: "shipped", remaining_amount: 0 },
        {
          id: 6,
          currency: "CNY",
          status: "shipped",
          remaining_amount: 7,
          archived_at: "2026-11-01",
        },
      ]),
    ).toEqual([
      { currency: "CNY", amount: 150 },
      { currency: "USD", amount: 20 },
    ]);
  });
});

describe("lastActivityDay", () => {
  it("returns the latest document day and skips empty dates", () => {
    expect(lastActivityDay(["2026-10-01", undefined, "2026-11-22"])).toBe(
      "2026-11-22",
    );
  });
  it("returns null when the customer has no documents", () => {
    expect(lastActivityDay([undefined, null])).toBeNull();
  });
});
