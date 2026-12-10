import { expect, it } from "vitest";
import { orderDeliveryState } from "./orderDelivery";
import { formatMoney } from "../shared/displayFormat";

const today = "2026-12-10";

it("shows how many days late a delivery was, keeping the expected date", () => {
  expect(
    orderDeliveryState(
      {
        status: "shipped",
        expected_delivery_at: "2026-12-07T16:00:00Z",
        actual_delivery_at: "2026-12-09T16:00:00Z",
      },
      today,
    ),
  ).toEqual({ kind: "delivered", actual: "2026-12-10", lateDays: 2 });
});

it("marks a delivered order without a recorded date", () => {
  expect(orderDeliveryState({ status: "completed" }, today)).toEqual({
    kind: "delivered",
    actual: null,
    lateDays: 0,
  });
});

it("counts overdue days for an undelivered order past its expected date", () => {
  expect(
    orderDeliveryState(
      { status: "draft", expected_delivery_at: "2026-12-04T16:00:00Z" },
      today,
    ),
  ).toEqual({ kind: "planned", expected: "2026-12-05", overdueDays: 5 });
  expect(
    orderDeliveryState(
      { status: "cancelled", expected_delivery_at: "2026-12-04T16:00:00Z" },
      today,
    ),
  ).toMatchObject({ overdueDays: 0 });
  expect(orderDeliveryState({ status: "draft" }, today)).toEqual({
    kind: "none",
  });
});

it("formats amounts with thousands separators and two decimals", () => {
  expect(formatMoney("CNY", 63570)).toBe("CNY 63,570.00");
  expect(formatMoney("USD", "1234.5")).toBe("USD 1,234.50");
});
