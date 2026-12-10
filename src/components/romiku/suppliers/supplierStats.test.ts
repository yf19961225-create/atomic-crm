import { expect, it } from "vitest";
import { supplierDeliveryStats } from "./supplierStats";

it("measures on-time delivery from received production orders", () => {
  expect(
    supplierDeliveryStats([
      {
        id: 1,
        status: "received",
        factory_due_at: "2026-10-30T15:59:59Z",
        status_changed_at: "2026-10-29T03:00:00Z",
      },
      {
        id: 2,
        status: "received",
        factory_due_at: "2026-11-08T15:59:59Z",
        status_changed_at: "2026-11-12T03:00:00Z",
      },
      {
        id: 3,
        status: "received",
        factory_due_at: "2026-11-08T15:59:59Z",
        status_changed_at: "2026-11-09T03:00:00Z",
      },
      { id: 4, status: "received", status_changed_at: "2026-11-09T03:00:00Z" },
      { id: 5, status: "scheduled", factory_due_at: "2026-12-20T15:59:59Z" },
      { id: 6, status: "cancelled" },
      { id: 7, status: "scheduled", archived_at: "2026-12-01T00:00:00Z" },
    ]),
  ).toEqual({
    total: 6,
    ongoing: 1,
    measured: 3,
    onTime: 1,
    averageDelay: 2.5,
  });
});
