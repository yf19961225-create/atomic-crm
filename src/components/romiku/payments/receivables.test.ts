import { describe, expect, it } from "vitest";
import {
  filterReceivables,
  receivableRows,
  reminderMailto,
  sumByCurrency,
} from "./receivables";

const today = "2026-12-10";
const order = (over: Record<string, unknown>) => ({
  id: String(over.id),
  document_number: `OD-${over.id}`,
  currency: "CNY",
  status: "shipped",
  remaining_amount: 100,
  received_amount: 0,
  deposit_remaining: 0,
  counterparty_snapshot: { name: "Buyer", email: "buyer@example.com" },
  ...over,
});

describe("receivableRows", () => {
  it("lists open orders by due date, most overdue first, undated last", () => {
    const rows = receivableRows(
      [
        order({ id: "a", balance_due_at: "2026-12-20" }),
        order({ id: "b" }),
        order({ id: "c", balance_due_at: "2026-11-16" }),
      ],
      today,
    );
    expect(rows.map((r) => [r.id, r.daysLeft])).toEqual([
      ["c", -24],
      ["a", 10],
      ["b", null],
    ]);
  });

  it("uses the deposit due date while the deposit is still short", () => {
    const [row] = receivableRows(
      [
        order({
          id: "d",
          deposit_remaining: 30,
          deposit_due_at: "2026-12-05",
          balance_due_at: "2027-01-30",
        }),
      ],
      today,
    );
    expect(row.part).toBe("deposit");
    expect(row.daysLeft).toBe(-5);
  });

  it("skips settled, archived, cancelled and voided orders", () => {
    expect(
      receivableRows(
        [
          order({ id: "1", remaining_amount: 0 }),
          order({ id: "2", archived_at: "2026-12-01" }),
          order({ id: "3", status: "cancelled" }),
          order({ id: "4", status: "voided" }),
        ],
        today,
      ),
    ).toEqual([]);
  });
});

describe("filterReceivables", () => {
  const rows = receivableRows(
    [
      order({ id: "late", balance_due_at: "2026-12-01" }),
      order({ id: "soon", balance_due_at: "2026-12-30" }),
      order({ id: "later", balance_due_at: "2027-03-01" }),
    ],
    today,
  );
  it("keeps only overdue rows", () => {
    expect(filterReceivables(rows, "overdue").map((r) => r.id)).toEqual([
      "late",
    ]);
  });
  it("keeps rows due within 30 days", () => {
    expect(filterReceivables(rows, "soon").map((r) => r.id)).toEqual(["soon"]);
  });
});

it("sums amounts per currency without mixing currencies", () => {
  expect(
    sumByCurrency([
      { currency: "CNY", amount: 10 },
      { currency: "USD", amount: 5 },
      { currency: "CNY", amount: 2.5 },
    ]),
  ).toEqual([
    { currency: "CNY", amount: 12.5 },
    { currency: "USD", amount: 5 },
  ]);
});

it("drafts an English reminder addressed to the buyer", () => {
  const [row] = receivableRows(
    [order({ id: "m", balance_due_at: "2026-12-01" })],
    today,
  );
  const link = decodeURIComponent(reminderMailto(row, "CNY 100.00"));
  expect(link).toContain("mailto:buyer@example.com");
  expect(link).toContain("Payment reminder - OD-m");
  expect(link).toContain(
    "balance payment of CNY 100.00 for order OD-m was due on 2026-12-01",
  );
});
