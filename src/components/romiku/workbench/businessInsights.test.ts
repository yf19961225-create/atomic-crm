import { expect, it } from "vitest";
import {
  daysAgo,
  inTransitAmounts,
  monthStart,
  receivablesAging,
  monthlySales,
  monthComparison,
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

it("counts valid orders once, by first confirmed Shanghai month, independent of origin", () => {
  const order = {
    id: "o",
    currency: "CNY",
    total: 110.25,
    status: "shipped",
    created_at: "2026-11-25",
    document_date: "2026-11-25",
    source_website_inquiry_id: "legacy",
  };
  const event = {
    id: "h",
    resource_id: "o",
    resource_type: "order",
    to_status: "confirmed",
    changed_at: "2026-11-30T16:00:00Z",
  };
  const result = monthlySales(
    [
      order,
      { ...order, id: "old", total: 42.01, status: "completed" },
      {
        ...order,
        id: "usd",
        currency: "USD",
        total: 500,
        document_date: today,
        created_at: today,
      },
      { ...order, id: "archived", archived_at: today },
      ...["draft", "cancelled", "voided"].map((status) => ({
        ...order,
        id: status,
        status,
        created_at: today,
      })),
    ],
    [
      { ...event, id: "newer", to_status: "shipped", changed_at: "2026-12-05" },
      { ...event, id: "draft", to_status: "draft", changed_at: "2026-11-25" },
      { ...event, id: "other", resource_type: "pi", changed_at: "2026-11-25" },
      event,
      {
        ...event,
        id: "migration",
        resource_id: "old",
        change_source: "migration",
      },
    ],
    today,
  );
  expect(result.months).toEqual([
    "2026-07",
    "2026-08",
    "2026-09",
    "2026-10",
    "2026-11",
    "2026-12",
  ]);
  expect(result.newOrders).toBe(1);
  expect(result.series).toEqual([
    { currency: "CNY", values: [0, 0, 0, 0, 42.01, 110.25] },
    { currency: "USD", values: [0, 0, 0, 0, 0, 500] },
  ]);
});
it("uses the first sale even after later state changes and skips future and old sales", () => {
  const rows = ["2025-07-01", "2026-01-01", "2026-01-17"].map(
    (document_date, id) => ({
      id,
      document_date,
      total: 100,
      status: "completed",
      currency: "USD",
    }),
  );
  const event = {
    id: 1,
    resource_type: "order",
    resource_id: 1,
    to_status: "confirmed",
    changed_at: "2025-12-10",
  };
  const { months, series } = monthlySales(
    rows,
    [
      { ...event, id: 2, to_status: "completed", changed_at: "2026-01-01" },
      event,
    ],
    "2026-01-09",
  );
  expect(months[0]).toBe("2025-08");
  expect(series[0].values).toEqual([0, 0, 0, 0, 100, 0]);
  expect(monthComparison(125, 100)).toBe("较上月 +25.0%");
  expect(monthComparison(0, 100)).toBe("较上月 −100.0%");
  expect(monthComparison(10, 0)).toBe("上月无销售额");
  expect(monthComparison(0, 0)).toBe("与上月持平");
});

it("computes month starts and look-back days across year boundaries", () => {
  expect(monthStart("2026-01-15", -1)).toBe("2025-12-01");
  expect(monthStart(today)).toBe("2026-12-01");
  expect(daysAgo("2026-01-10", 90)).toBe("2025-10-12");
});
