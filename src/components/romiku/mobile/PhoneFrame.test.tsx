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

const orderRows = [
  {
    id: "c",
    name: "已交付客户",
    number: "OD-03",
    mine: true,
    status: "completed",
    remaining: 0,
  },
  {
    id: "b",
    name: "同事客户",
    number: "OD-02",
    mine: false,
    status: "in_production",
    remaining: 500,
  },
  {
    id: "a",
    name: "共同负责",
    number: "OD-01",
    mine: true,
    status: "ready_to_ship",
    remaining: 300,
  },
].map((o) => ({ ...o, total: 500, currency: "CNY" }));
const phone = (admin: boolean, route = "/?phone=orders") => {
  const data = {
    ...s,
    allOrders: admin,
    orders: admin ? orderRows : orderRows.filter((o) => o.mine),
  };
  return render(
    <MemoryRouter initialEntries={[route]}>
      <PhoneView
        s={data}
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
};
it("defaults to all admin orders with open ones first, combines scope, status and search", async () => {
  const page = await phone(true);
  const ids = () =>
    Array.from(document.querySelectorAll(".ph-order"), (el) =>
      el.getAttribute("href"),
    );
  expect(ids()).toEqual(["/orders/b", "/orders/a", "/orders/c"]);
  await page.getByRole("button", { name: "我的订单" }).click();
  expect(ids()).toEqual(["/orders/a", "/orders/c"]);
  await page
    .getByRole("combobox", { name: "订单状态" })
    .selectOptions("ready_to_ship");
  expect(ids()).toEqual(["/orders/a"]);
  await page.getByRole("button", { name: "全部订单" }).click();
  await page.getByRole("searchbox").fill("od-02");
  expect(ids()).toEqual([]);
  await page
    .getByRole("combobox", { name: "订单状态" })
    .selectOptions("in_production");
  expect(ids()).toEqual(["/orders/b"]);
});
it("leaves staff with their own list, no scope switch and the existing full list link", async () => {
  const page = await phone(false);
  await expect
    .element(page.getByRole("heading", { name: "我的订单" }))
    .toBeVisible();
  await expect
    .element(page.getByRole("link", { name: "全部订单" }))
    .toHaveAttribute("href", "/orders");
  expect(page.getByRole("button", { name: "全部订单" }).query()).toBeNull();
  expect(document.querySelector(".ph-order")?.getAttribute("href")).toBe(
    "/orders/a",
  );
});
it.each([
  [true, "全部待收款", "800.00"],
  [false, "我的待收款", "300.00"],
] as const)(
  "shows the correct receivables scope for admin=%s",
  async (admin, label, total) => {
    const page = await phone(admin, "/");
    await expect.element(page.getByText(label)).toBeVisible();
    expect(document.querySelector(".ph-amount")?.textContent).toContain(total);
  },
);
