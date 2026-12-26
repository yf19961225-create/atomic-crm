import { it, expect } from "vitest";
import {
  agenda,
  notificationBatch,
  defaults,
  type Source,
  type Entry,
  nextOccurrence,
  validEndpoint,
} from "../../../../supabase/functions/_shared/romikuPhone";
const now = Date.parse("2026-12-26T09:32:00+08:00");
const due = "2026-12-26T09:00:00+08:00";
const item: Entry = {
  id: "a",
  kind: "balance",
  title: "示例",
  due,
  amount: 54570,
  currency: "CNY",
};
const data = (...items: Entry[]): Source => ({
  items,
  states: {},
  prefs: defaults,
  orders: [],
});
it("uses actual remaining money, respects delivery-based terms, skips settled orders", () => {
  const credit = { ...item, days: 30, due: "2026-11-01T00:00:00Z" };
  expect(
    agenda(data(credit, { ...item, id: "b", amount: 0 }), now),
  ).toHaveLength(0);
  const [row] = agenda(
    data({ ...credit, delivery: "2026-11-25T16:01:00Z" }),
    now,
  );
  expect(row.day).toBe("2026-12-26");
  expect(row.detail).toContain("54,570.00");
});
it("groups factory children under their order and separates different orders", () => {
  const p: Entry = { ...item, kind: "factory", parent: "o" };
  const rows = agenda(
    data(p, { ...p, id: "b" }, { ...p, id: "c", parent: "y" }),
    now,
  );
  expect(rows).toHaveLength(2);
  expect(rows.map((t) => t.count).sort()).toEqual([1, 2]);
});
it("keeps snooze separate from read, schedule changes and completion", () => {
  const s = data(item);
  const [one] = agenda(s, now);
  s.states[one.key] = { seen: true };
  expect(agenda(s, now)[0].unread).toBe(false);
  s.states[one.key] = {
    seen: true,
    snooze: new Date(now + 60000).toISOString(),
  };
  expect(
    notificationBatch(s, now).filter((b) => b.kind !== "digest"),
  ).toHaveLength(0);
  expect(agenda(s, now + 60000)[0].unread).toBe(true);
  s.states[one.key] = { done: true };
  expect(agenda(s, now)).toHaveLength(0);
  s.items = [{ ...item, due: "2026-12-27" }];
  expect(agenda(s, now)).toHaveLength(1);
});
it("advances recurring tasks from original date and handles leap months", () => {
  const first = Date.parse("2024-01-31T02:00Z");
  expect(
    new Date(
      nextOccurrence(first, "month", Date.parse("2024-02-29T03:00Z")),
    ).toISOString(),
  ).toBe("2024-02-29T02:00:00.000Z");
  expect(nextOccurrence(first, "week", first + 8 * 86400000)).toBe(
    first + 7 * 86400000,
  );
  expect(nextOccurrence(first, "day", first + 86400000)).toBe(first + 86400000);
});
it("respects quiet hours, privacy, category opt-outs and advance time", () => {
  const s = data({
    ...item,
    kind: "task",
    due: new Date(now + 30 * 60000).toISOString(),
    early: 30,
  });
  expect(notificationBatch(s, now - 1).some((t) => t.kind === "task")).toBe(
    false,
  );
  const push = notificationBatch(s, now).find((t) => t.kind === "task")!;
  expect(push.body).not.toContain("示例");
  expect(push.body).not.toContain("54,570");
  expect(notificationBatch(s, Date.parse("2026-12-26T14:00Z"))).toEqual([]);
  s.prefs = { ...defaults, muted: ["task", "digest"] };
  expect(notificationBatch(s, now)).toEqual([]);
});
it("rejects non-push URLs", () => {
  expect(validEndpoint("https://web.push.apple.com/Q1")).toBe(true);
  for (const url of [
    "http://web.push.apple.com/x",
    "https://web.push.apple.com.evil.org/x",
    "https://web.push.apple.com@localhost/x",
    "https://localhost/",
  ])
    expect(validEndpoint(url)).toBe(false);
});
it("schedules different factory days independently even under one parent", () => {
  const factory: Entry = { ...item, kind: "factory", parent: "o" };
  const rows = agenda(
    data(factory, { ...factory, id: "b", due: "2026-12-27" }),
    now,
  );
  expect(rows.map((r) => r.count)).toEqual([1, 1]);
});
it("uses a payment deep link, equal quiet times disable quiet hours", () => {
  const s = data(item);
  s.prefs = { ...defaults, start: "09:00", end: "09:00" };
  expect(
    notificationBatch(s, now).find((x) => x.kind === "balance")?.href,
  ).toBe("/orders/a?tab=payments");
});
it("keeps an overdue follow-up after a previous snooze expires", () => {
  const s = data(item);
  const row = agenda(s, now)[0];
  s.states[row.key] = {
    snooze: new Date(now + 600000).toISOString(),
    seen: true,
  };
  expect(
    notificationBatch(s, now + 3 * 86400000).some((p) => p.kind === "balance"),
  ).toBe(true);
});
it("sends only the remaining milestone when today's advance reminder is already past", () => {
  const list = notificationBatch(data({ ...item, due: "2026-12-29" }), now);
  expect(list.find((t) => t.kind === "balance")).toBeDefined();
  expect(
    notificationBatch(data({ ...item, due: "2026-12-30" }), now).some(
      (t) => t.kind === "balance",
    ),
  ).toBe(false);
});
it("retains the milestone and legacy actions across business hour changes", () => {
  const s = data(item);
  const [row] = agenda(s, now);
  const old = "balance:a:" + Date.parse(due) + ":" + Date.parse(due);
  s.prefs = { ...defaults, hour: "11:30" };
  const later = now + 3 * 3600000;
  expect(agenda(s, later)[0].key).toBe(row.key);
  expect(agenda(s, now)[0].upcoming).toBe(true);
  s.states[old] = { seen: true };
  expect(agenda(s, later)[0].unread).toBe(false);
  s.states[old] = { done: true };
  expect(agenda(s, later)).toEqual([]);
  expect(agenda(s, later - 3 * 86400000)).toHaveLength(1);
});
it("sends factory overdue milestones only for confirmed factory dates", () => {
  const s = data({ ...item, kind: "factory", parent: "o" });
  const days = Array.from({ length: 12 }, (_, i) => i - 3);
  const pushes = () =>
    days.filter((d) =>
      notificationBatch(s, now + d * 86400000).some(
        (x) => x.kind === "factory",
      ),
    );
  expect(pushes()).toEqual([-3, -1, 0, 1, 3, 7]);
  s.items[0].factoryDue = null;
  expect(pushes()).toEqual([-3, -1, 0]);
});
it("replaces completed-order factory notices with one production check", () => {
  const p: Entry = { ...item, kind: "factory", parent: "o", review: true };
  const s = data(p, { ...p, id: "b" });
  s.prefs = { ...defaults, muted: ["digest"] };
  expect(notificationBatch(s, now)).toMatchObject([
    { title: "核实生产子单状态", href: "/production/a" },
  ]);
  expect(agenda(s, now)[0].count).toBe(2);
  expect(notificationBatch(s, now + 86400000)).toEqual([]);
  expect(notificationBatch(s, now - 86400000)).toEqual([]);
  s.prefs.muted.push("factory");
  expect(notificationBatch(s, now)).toEqual([]);
});
