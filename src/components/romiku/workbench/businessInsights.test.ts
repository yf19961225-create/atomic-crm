import { expect, it } from "vitest";
import {
  daysAgo,
  inTransitAmounts,
  monthStart,
  receivablesAging,
  sourceConversion,
} from "./businessInsights";

const today = "2026-12-10";

it("ages receivables per currency without adding currencies together", () => {
  // Arrange
  const orders = [
    {
      id: 1,
      currency: "CNY",
      remaining_amount: 9180,
      balance_due_at: "2026-12-20",
    },
    {
      id: 2,
      currency: "CNY",
      remaining_amount: 10515,
      balance_due_at: "2026-11-25",
    },
    {
      id: 3,
      currency: "CNY",
      remaining_amount: 1000,
      balance_due_at: "2026-10-01",
    },
    { id: 4, currency: "USD", remaining_amount: 5140 },
    {
      id: 5,
      currency: "CNY",
      remaining_amount: 0,
      balance_due_at: "2026-10-01",
    },
    { id: 6, currency: "CNY", remaining_amount: 700, status: "voided" },
    {
      id: 7,
      currency: "CNY",
      remaining_amount: 700,
      archived_at: "2026-11-01",
    },
  ];

  // Act
  const aging = receivablesAging(orders, today);

  // Assert
  expect(aging).toEqual({
    CNY: { current: 9180, within30: 10515, over30: 1000 },
    USD: { current: 5140, within30: 0, over30: 0 },
  });
});

it("sums money in transit only for confirmed, in-production and ready orders", () => {
  expect(
    inTransitAmounts([
      { id: 1, status: "in_production", currency: "CNY", total: 63570 },
      { id: 2, status: "ready_to_ship", currency: "CNY", total: 1480 },
      { id: 3, status: "shipped", currency: "CNY", total: 9180 },
      { id: 4, status: "confirmed", currency: "USD", total: 100 },
    ]),
  ).toEqual({ CNY: 65050, USD: 100 });
});

it("attributes recent orders to inquiries, outbound development or direct", () => {
  const rows = sourceConversion(
    [
      { id: 1, source_website_inquiry_id: "i" },
      { id: 2, outbound_company_id: "c" },
      { id: 3 },
      { id: 4, status: "cancelled", source_website_inquiry_id: "i2" },
    ],
    28,
    12,
  );
  expect(rows.map((r) => [r.label, r.deals, r.leads])).toEqual([
    ["网站询盘", 1, 28],
    ["外贸开发", 1, 12],
    ["老客户 / 直接下单", 1, null],
  ]);
});

it("computes month starts and look-back days across year boundaries", () => {
  expect(monthStart("2026-01-15", -1)).toBe("2025-12-01");
  expect(monthStart(today)).toBe("2026-12-01");
  expect(daysAgo("2026-01-10", 90)).toBe("2025-10-12");
});
