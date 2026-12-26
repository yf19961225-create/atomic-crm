import { expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { MemoryRouter } from "react-router";
import { PhoneView } from "./PhoneFrame";
import {
  defaults,
  type Source,
} from "../../../../supabase/functions/_shared/romikuPhone";
import { taskWrite } from "../calendar/aggregation";
const now = Date.parse("2026-12-26T10:00:00+08:00");
const s: Source = {
  items: [
    {
      id: "a",
      kind: "balance",
      title: "示例客户",
      amount: 54570,
      currency: "CNY",
      due: "2026-12-26",
    },
  ],
  prefs: defaults,
  orders: [],
  states: {},
};
it("opens the payment tab and snoozes without completing a payment", async () => {
  const change = vi.fn();
  const screen = await render(
    <MemoryRouter initialEntries={["/?phone=messages"]}>
      <PhoneView
        s={s}
        now={now}
        change={change}
        save={vi.fn()}
        mark={vi.fn()}
        refresh={vi.fn()}
      >
        原工作台
      </PhoneView>
    </MemoryRouter>,
  );
  await expect
    .element(screen.getByRole("link", { name: /示例客户/ }))
    .toHaveAttribute("href", "/orders/a?tab=payments");
  await screen.getByRole("button", { name: "示例客户 提醒操作" }).click();
  await screen.getByRole("button", { name: "10 分钟后" }).click();
  expect(change).toHaveBeenCalledWith(
    expect.objectContaining({ kind: "balance" }),
    { seen: true, snooze: expect.any(String) },
  );
});
it("offers the existing task route and keeps the old workbench accessible", async () => {
  const screen = await render(
    <MemoryRouter initialEntries={["/?phone=classic"]}>
      <PhoneView
        s={s}
        now={now}
        change={vi.fn()}
        save={vi.fn()}
        mark={vi.fn()}
        refresh={vi.fn()}
      >
        原工作台
      </PhoneView>
    </MemoryRouter>,
  );
  await expect.element(screen.getByText("原工作台")).toBeVisible();
  await screen.getByRole("button", { name: "新建" }).click();
  await expect
    .element(screen.getByRole("link", { name: "新建提醒" }))
    .toHaveAttribute("href", "/calendar/tasks/new");
});
it("retains task associations and persists repeat settings only with a date", () => {
  const fields = {
    title: "查交期",
    priority: "high",
    recurrence: { repeat: "week", early: 30 },
  };
  expect(() => taskWrite(fields, "order_id", "o")).toThrow("截止日期");
  expect(
    taskWrite(
      { ...fields, due_at: new Date(now).toISOString() },
      "order_id",
      "o",
    ),
  ).toMatchObject({ ...fields, order_id: "o" });
});
it("shows both open children on a single completed-order review", async () => {
  const items = ["a", "b"].map((id) => ({
    id,
    kind: "factory" as const,
    parent: "o",
    review: true,
    title: "核对子单",
    number: "PO-" + id,
    due: "2026-12-26",
  }));
  const screen = await render(
    <MemoryRouter initialEntries={["/?phone=messages"]}>
      <PhoneView
        s={{ ...s, items }}
        now={now}
        change={vi.fn()}
        save={vi.fn()}
        mark={vi.fn()}
        refresh={vi.fn()}
      >
        原工作台
      </PhoneView>
    </MemoryRouter>,
  );
  await expect
    .element(screen.getByText(/核实生产子单状态 · 2 个子单/))
    .toBeVisible();
  await screen.getByRole("button", { name: "核对子单 提醒操作" }).click();
  for (const i of items)
    await expect
      .element(screen.getByRole("link", { name: new RegExp(i.number) }))
      .toHaveAttribute("href", "/production/" + i.id);
});
