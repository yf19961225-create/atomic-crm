import { vi } from "vitest";
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/components/atomic-crm/providers/supabase/supabase", () => ({
  getSupabaseClient: () => ({ rpc }),
}));
import { render } from "vitest-browser-react";
import { CoreAdminContext, type AuthProvider } from "ra-core";
import fakeRestDataProvider from "ra-data-fakerest";
import { MemoryRouter, Route, Routes } from "react-router";
import { workbenchTasks } from "./workbenchTasks";
import { RomikuWorkbench } from "./RomikuWorkbench";
import { romikuRoutes } from "../routes/RomikuRoutes";

const event = (
  id: string,
  type: string,
  table: string,
  owner = "user-one",
  due = "2026-09-17T10:00:00Z",
) => ({
  id: `${type}:${id}`,
  source_id: id,
  event_type: type,
  source_table: table,
  title: id,
  owner_id: owner,
  due_at: due,
  status: "pending_contact",
  is_overdue: true,
});
const seed = () => ({
  sales: [
    { id: 1, user_id: "user-one", first_name: "Alice", last_name: "One" },
    { id: 2, user_id: "user-two", first_name: "Bob", last_name: "Two" },
  ],
  romiku_status_history: [],
  romiku_formal_customers: [],
  romiku_calendar: [
    event("WI-due", "inquiry_follow_up", "romiku_website_inquiries"),
    event(
      "OUT-due",
      "outbound_follow_up",
      "romiku_outbound_companies",
      "user-two",
    ),
  ],
  romiku_workbench: [
    event(
      "OUT-old",
      "outbound_follow_up",
      "romiku_outbound_companies",
      "user-two",
      "2026-09-10T10:00:00Z",
    ),
    event(
      "OUT-next",
      "outbound_follow_up",
      "romiku_outbound_companies",
      "user-one",
      "2099-09-10T10:00:00Z",
    ),
  ],
  romiku_website_inquiries: [
    {
      id: "WI-new",
      document_number: "WI-new",
      status: "pending_screening",
      owner_id: "user-one",
    },
    {
      id: "WI-pending",
      document_number: "WI-pending",
      status: "pending_contact",
      owner_id: "user-two",
    },
  ],
  romiku_quotes: [
    {
      id: "Q-open",
      document_number: "Q-open",
      status: "pending_quote",
      owner_id: "user-one",
    },
    { id: "Q-closed", document_number: "Q-closed", status: "declined" },
  ],
  romiku_pis: [{ id: "PI-open", document_number: "PI-open", status: "sent" }],
  romiku_order_totals: [
    {
      id: "O-deposit",
      document_number: "O-deposit",
      status: "confirmed",
      remaining_amount: 100,
      deposit_remaining: 30,
      currency: "USD",
      deposit_due_at: "2026-09-01T10:00:00Z",
    },
  ],
  romiku_production_orders: [
    {
      id: "PO-open",
      document_number: "PO-open",
      status: "in_production",
      factory_due_at: "2026-09-02T10:00:00Z",
      anomaly_flags: ["delay"],
    },
  ],
  romiku_packing_lists: [
    {
      id: "PL-open",
      document_number: "PL-open",
      packing_at: "2026-09-18T10:00:00Z",
    },
  ],
  romiku_manual_tasks: [],
  romiku_outbound_companies: [{ id: "OUT-old", name: "Buyer" }],
});
async function setup(path = "/") {
  const provider = fakeRestDataProvider(seed());
  const reads = vi.spyOn(provider, "getList");
  const authProvider = {
    getIdentity: async () => ({ id: 1 }),
    checkAuth: async () => {},
    checkError: async () => {},
    login: async () => {},
    logout: async () => {},
  } as AuthProvider;
  const screen = await render(
    <MemoryRouter initialEntries={[path]}>
      <CoreAdminContext dataProvider={provider} authProvider={authProvider}>
        <Routes>
          <Route path="/" element={<RomikuWorkbench />} />
          {romikuRoutes}
        </Routes>
      </CoreAdminContext>
    </MemoryRouter>,
  );
  return { screen, provider, reads };
}
it("keeps historical inquiries out of counts, filters and links while retaining original business links", async () => {
  const rows = [
    {
      id: "c",
      kind: "collection",
      source_table: "romiku_orders",
      source_id: "O-deposit",
      title: "O-deposit",
      status: "deposit",
      amount: 30,
      currency: "USD",
    },
    {
      id: "i",
      kind: "inquiry",
      source_table: "romiku_website_inquiries",
      source_id: "WI-new",
      title: "WI-new",
      status: "pending_screening",
    },
    {
      id: "o",
      kind: "outbound_follow_up",
      source_table: "romiku_outbound_companies",
      source_id: "OUT-old",
      title: "OUT-old",
      status: "following_up",
    },
    {
      id: "q",
      kind: "quote",
      source_table: "romiku_quotes",
      source_id: "Q-open",
      title: "Q-open",
      status: "sent",
    },
  ];
  rpc.mockImplementation(async (name, args) => {
    expect(name).toBe("romiku_workbench_feed");
    const filtered = rows.filter((r) => !args.p_kind || r.kind === args.p_kind);
    return {
      data: {
        rows: filtered,
        total: filtered.length,
        counts: { all: 4, recent: 4, arrange: 0, collection: 1 },
        unknown_total: 2,
        potential_receivables: [{ currency: "CNY", amount: 7087 }],
        raw_count: 4,
      },
      error: null,
    };
  });
  const { screen, provider, reads } = await setup("/");
  await expect
    .element(screen.getByRole("button", { name: "今天和逾期 3", exact: true }))
    .toBeVisible();
  await expect
    .element(screen.getByText("本月销售额", { exact: true }))
    .toBeVisible();
  await expect
    .element(screen.getByText("本月新增订单", { exact: true }))
    .toBeVisible();
  await expect
    .element(screen.getByText("近 6 个月销售趋势", { exact: true }))
    .toBeVisible();
  for (const resource of ["romiku_order_totals", "romiku_status_history"]) {
    const query = reads.mock.calls.find(([table]) => resource === table)?.[1];
    expect(query?.meta?.columns).toContain("id");
    expect(query?.meta?.columns).not.toContain("counterparty_snapshot");
    expect(query?.pagination?.perPage).toBeGreaterThan(100);
  }
  expect(document.body.textContent).not.toContain("询盘");
  expect(
    (await provider.getOne("romiku_website_inquiries", { id: "WI-new" })).data
      .id,
  ).toBe("WI-new");
  await expect
    .element(screen.getByRole("button", { name: "待收款 1", exact: true }))
    .toBeVisible();
  await expect
    .element(screen.getByText(/潜在应收：CNY 7,087.00/))
    .toBeVisible();
  await expect
    .element(screen.getByRole("link", { name: "O-deposit", exact: true }))
    .toHaveAttribute("href", "/orders/O-deposit");
  await expect
    .element(screen.getByRole("complementary", { name: "业务提醒" }))
    .toBeVisible();
  await screen.getByRole("button", { name: "查看全部", exact: true }).click();
  await expect.element(screen.getByText("3 项待办")).toBeVisible();
  expect(document.body.textContent).not.toContain("询盘");
  expect(
    document.querySelector('option[value="pending_screening"]'),
  ).toBeNull();
  expect(document.querySelector('a[href*="website-inquiries"]')).toBeNull();
  await screen
    .getByLabelText("来源类型", { exact: true })
    .selectOptions("quote");
  await expect.element(screen.getByText("1 项待办")).toBeVisible();
  await expect
    .element(screen.getByRole("link", { name: "OUT-old", exact: true }))
    .not.toBeInTheDocument();
  await screen.getByRole("button", { name: "全部待办", exact: true }).click();
  await expect
    .element(screen.getByRole("link", { name: "Q-open", exact: true }))
    .toHaveAttribute("href", "/quotes/Q-open");
  await expect
    .element(screen.getByRole("link", { name: "Q-closed", exact: true }))
    .not.toBeInTheDocument();
  const links = Array.from(document.querySelectorAll("article a")).map(
    (a) => a.textContent,
  );
  expect(links).not.toContain("WI-new");
  expect(links.indexOf("O-deposit")).toBeLessThan(links.indexOf("OUT-old"));
  expect(links).toContain("O-deposit");
});

it("shows date aggregation with owner and only-mine filters using auth UUID mapping", async () => {
  const { screen } = await setup("/calendar");
  await expect.element(screen.getByText("日历", { exact: true })).toBeVisible();
  await expect
    .element(screen.getByLabelText("负责人", { exact: true }))
    .toBeVisible();
  expect(document.body.textContent).not.toContain("询盘");
  expect(document.body.textContent).not.toContain("WI-due");
  expect(
    document.querySelector('option[value="romiku_website_inquiries"]'),
  ).toBeNull();
  await screen.getByLabelText("仅看我的", { exact: true }).click();
  await screen.getByLabelText("仅看我的", { exact: true }).click();
  await screen
    .getByLabelText("负责人", { exact: true })
    .selectOptions("user-two");
  await expect
    .element(screen.getByLabelText("来源类型", { exact: true }))
    .toBeVisible();
});
it("creates and completes manual tasks with one supported source without writing calendar events", async () => {
  const { screen, provider } = await setup("/calendar/tasks/new");
  await screen.getByLabelText("任务标题", { exact: true }).fill("Call buyer");
  await screen
    .getByLabelText("关联来源", { exact: true })
    .selectOptions("outbound_company_id");
  await screen
    .getByLabelText("来源记录", { exact: true })
    .selectOptions("OUT-old");
  await screen
    .getByLabelText("优先级", { exact: true })
    .selectOptions("urgent");
  await screen.getByRole("button", { name: "保存任务", exact: true }).click();
  await expect
    .element(screen.getByRole("link", { name: "打开关联来源", exact: true }))
    .toHaveAttribute("href", "/outbound-development?record=OUT-old");
  const list = {
    pagination: { page: 1, perPage: 100 },
    sort: { field: "id", order: "ASC" as const },
    filter: {},
  };
  const tasks = (await provider.getList("romiku_manual_tasks", list)).data;
  expect(tasks).toHaveLength(1);
  expect(tasks[0]).toMatchObject({
    title: "Call buyer",
    priority: "urgent",
    outbound_company_id: "OUT-old",
    quote_id: null,
  });
  expect((await provider.getList("romiku_calendar", list)).data).toHaveLength(
    2,
  );
  await screen.getByLabelText("已完成", { exact: true }).click();
  await screen.getByRole("button", { name: "保存任务", exact: true }).click();
  await expect
    .poll(
      async () =>
        (await provider.getOne("romiku_manual_tasks", { id: tasks[0].id })).data
          .completed_at,
    )
    .toBeTruthy();
});

it("fills a page even when the server returns an entire batch of retired tasks first", async () => {
  const rows = Array.from({ length: 125 }, (_, i) =>
    i < 100 ? { kind: "inquiry", id: i } : { kind: "order_delivery", id: i },
  );
  rpc.mockImplementation(async (_name, args) => ({
    data: {
      rows: rows.slice(args.p_offset, args.p_offset + args.p_limit),
      total: rows.length,
      counts: { collection: 0 },
    },
  }));
  const feed = await workbenchTasks("all");
  expect(feed.total).toBe(25);
  expect(feed.rows[0].id).toBe(100);
  expect(feed.rows[20].id).toBe(120);
});
