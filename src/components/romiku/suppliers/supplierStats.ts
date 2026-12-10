import type { RaRecord } from "ra-core";
import { daysBetween, shanghaiDay } from "../shared/displayFormat";

/**
 * Delivery record of a factory. A received production order counts as on
 * time when it was marked received on or before its factory due date; the
 * day it was marked received stands in for the real arrival day.
 */
export function supplierDeliveryStats(productions: RaRecord[]) {
  const live = productions.filter((p) => !p.archived_at);
  const ongoing = live.filter(
    (p) => p.status !== "received" && p.status !== "cancelled",
  ).length;
  const lateness = live
    .filter((p) => p.status === "received")
    .map((p) => {
      const due = shanghaiDay(p.factory_due_at);
      const done = shanghaiDay(p.status_changed_at);
      return due && done ? daysBetween(due, done) : null;
    })
    .filter((days): days is number => days !== null);
  const late = lateness.filter((days) => days > 0);
  return {
    total: live.length,
    ongoing,
    measured: lateness.length,
    onTime: lateness.length - late.length,
    averageDelay: late.length
      ? Math.round((late.reduce((a, b) => a + b, 0) / late.length) * 10) / 10
      : 0,
  };
}
