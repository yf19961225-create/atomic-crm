import { withAtomicDocuments } from "../commercial/tests/withAtomicDocuments";
import { RomikuWorkbench } from "../workbench/RomikuWorkbench";
import { actionResources } from "../workbench/actions";
import { expect, it, vi, beforeEach } from "vitest";
import { render } from "vitest-browser-react";
import { CoreAdminContext } from "ra-core";
import fakeRestDataProvider from "ra-data-fakerest";
import { MemoryRouter, Route, Routes } from "react-router";
import { romikuRoutes } from "../routes/RomikuRoutes";
import "@/index.css";
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/components/atomic-crm/providers/supabase/supabase", () => ({
  getSupabaseClient: () => ({ rpc }),
}));
beforeEach(() => {
  rpc.mockReset();
});
const orderPreflight = (id: string, label: string) => ({
  data: {
    ok: true,
    deletable: [
      {
        order_id: id,
        document_number: label,
        delete_mode: "order_only",
        production_count: 0,
        packing_count: 0,
        payment_count: 0,
        cascade_productions: [],
        blocked_reasons: [],
      },
    ],
    blocked: [],
  },
  error: null,
});
const cases = [
  ["quote", "/quotes", "romiku_quote_totals"],
  ["pi", "/pi", "romiku_pi_totals"],
  ["order", "/orders", "romiku_order_totals"],
  ["packing", "/packing-shipping", "romiku_packing_lists"],
  ["production", "/production", "romiku_production_orders"],
  ["outbound", "/outbound-development", "romiku_outbound_companies"],
] as const;
async function setup(path: string, resource: string, count = 1) {
  const provider = withAtomicDocuments(
    fakeRestDataProvider({
      [resource]: Array.from({ length: count }, (_, i) => ({
        id: String(i + 1),
        order_id: "parent-qa",
        document_number: `DELETE-${i + 1}`,
        name: `DELETE-${i + 1}`,
        status: "pending_quote",
        currency: "USD",
        total: 0,
        created_at: String(i).padStart(3, "0"),
      })),
      romiku_orders: [
        {
          id: "parent-qa",
          document_number: "ORDER-QA",
          expected_delivery_at: null,
        },
      ],
      sales: [],
      romiku_outbound_contacts: [],
      romiku_outbound_followups: [],
    }),
  );
  const aggregate = async () => {
    const records = (
      await provider.getList(resource, {
        filter: {},
        pagination: { page: 1, perPage: 100 },
        sort: { field: "id", order: "ASC" },
      })
    ).data;
    return {
      data: {
        rows: records.length
          ? [
              {
                id: "parent-qa",
                document_number: "ORDER-QA",
                document_date: "2026-10-26",
                customer_name: "QA Buyer",
                production_count: records.length,
                ongoing_count: records.length,
                received_count: 0,
                cancelled_count: 0,
                effective_count: records.length,
                latest_factory_due_at: null,
                latest_created_at: "2026-10-26",
              },
            ]
          : [],
        total: records.length ? 1 : 0,
      },
      error: null,
    };
  };
  if (resource === "romiku_production_orders")
    rpc.mockImplementation(aggregate);
  const screen = await render(
    <MemoryRouter initialEntries={[path]}>
      <CoreAdminContext dataProvider={provider}>
        <Routes>{romikuRoutes}</Routes>
      </CoreAdminContext>
    </MemoryRouter>,
  );
  return { screen, provider, aggregate };
}
for (const [kind, path, resource] of cases) {
  it(`${kind}: confirms before RPC and refreshes list/count after success`, async () => {
    const { screen, provider, aggregate } = await setup(path, resource);
    rpc.mockImplementation(async (name, args) => {
      if (name === "romiku_list_production_order_groups") return aggregate();
      if (kind === "order" && name === "romiku_order_delete_preflight")
        return orderPreflight("1", "DELETE-1");
      expect(name).toBe("romiku_delete_record");
      expect(args).toEqual({ kind, record_id: "1" });
      await provider.delete(resource, { id: "1" });
      return { data: { ok: true }, error: null };
    });
    if (kind === "production")
      await screen
        .getByRole("button", { name: "展开 ORDER-QA", exact: true })
        .click();
    await screen.getByRole("button", { name: "更多操作 DELETE-1" }).click();
    await screen.getByRole("menuitem", { name: "删除", exact: true }).click();
    await expect.element(screen.getByRole("dialog")).toBeVisible();
    expect(
      rpc.mock.calls.filter(
        ([name]) =>
          ![
            "romiku_order_delete_preflight",
            "romiku_list_production_order_groups",
          ].includes(name),
      ),
    ).toHaveLength(0);
    await screen.getByRole("button", { name: "取消", exact: true }).click();
    expect(
      rpc.mock.calls.filter(
        ([name]) =>
          ![
            "romiku_order_delete_preflight",
            "romiku_list_production_order_groups",
          ].includes(name),
      ),
    ).toHaveLength(0);
    await screen.getByRole("button", { name: "更多操作 DELETE-1" }).click();
    await screen.getByRole("menuitem", { name: "删除", exact: true }).click();
    await screen
      .getByRole("button", {
        name: kind === "order" ? "删除订单及未执行生产单" : "确认删除",
        exact: true,
      })
      .click();
    await expect.element(screen.getByText(/共 0/)).toBeVisible();
    await expect
      .element(screen.getByRole("button", { name: "更多操作 DELETE-1" }))
      .not.toBeInTheDocument();
  });
}
it("returns to the previous page when its last record is deleted", async () => {
  const { screen, provider } = await setup(
    "/quotes",
    "romiku_quote_totals",
    26,
  );
  rpc.mockImplementation(async (_name, args) => {
    await provider.delete("romiku_quote_totals", { id: args.record_id });
    return { data: { ok: true }, error: null };
  });
  await screen.getByRole("button", { name: "下一页" }).click();
  // While the page changes, DELETE-10 through DELETE-19 also match a prefix.
  await screen
    .getByRole("button", { name: "更多操作 DELETE-1", exact: true })
    .click();
  await screen.getByRole("menuitem", { name: "删除", exact: true }).click();
  await screen.getByRole("button", { name: "确认删除", exact: true }).click();
  await expect
    .element(screen.getByText("第 1 页 · 共 25 张报价单"))
    .toBeVisible();
});
for (const transport of [false, true])
  it(`keeps record and shows a safe reason (transport=${transport})`, async () => {
    const { screen } = await setup("/quotes", "romiku_quote_totals");
    rpc.mockResolvedValue(
      transport
        ? {
            data: null,
            error: { message: "violates foreign key secret_constraint" },
          }
        : {
            data: {
              ok: false,
              code: "HAS_DOWNSTREAM",
              message: "该报价单已有 1 张 PI、0 张订单，无法删除。",
              dependencies: { pi: 1, orders: 0 },
            },
            error: null,
          },
    );
    await screen.getByRole("button", { name: "更多操作 DELETE-1" }).click();
    await screen.getByRole("menuitem", { name: "删除", exact: true }).click();
    await screen.getByRole("button", { name: "确认删除", exact: true }).click();
    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent(
        transport
          ? "删除失败，请刷新后重试。"
          : "该报价单已有 1 张 PI、0 张订单，无法删除。",
      );
    await expect.element(screen.getByText(/共 1/)).toBeVisible();
  });

it("Workbench deletes only manual tasks and keeps derived sources", async () => {
  const provider = fakeRestDataProvider({
    ...Object.fromEntries(actionResources.map((resource) => [resource, []])),
    sales: [],
    romiku_quotes: [
      { id: "q", document_number: "KEEP-QUOTE", status: "pending_quote" },
    ],
    romiku_manual_tasks: [{ id: "t", title: "DELETE-TASK", quote_id: "q" }],
  });
  rpc.mockImplementation(async (name, args) => {
    if (name === "romiku_workbench_feed") {
      const tasks = (
        await provider.getList("romiku_manual_tasks", {
          filter: {},
          pagination: { page: 1, perPage: 100 },
          sort: { field: "id", order: "ASC" },
        })
      ).data;
      const rows = [
        {
          id: "q",
          source_id: "q",
          source_table: "romiku_quotes",
          title: "KEEP-QUOTE",
          kind: "quote",
          status: "pending_quote",
        },
        ...tasks.map((t) => ({
          id: t.id,
          source_id: t.id,
          source_table: "romiku_manual_tasks",
          title: t.title,
          kind: "task",
          status: "pending",
        })),
      ];
      return {
        data: {
          rows: args.p_tab === "recent" ? [] : rows,
          total: args.p_tab === "recent" ? 0 : rows.length,
          counts: {
            all: rows.length,
            recent: 0,
            arrange: rows.length,
            collection: 0,
          },
          unknown_total: 0,
          potential_receivables: [],
          raw_count: rows.length,
        },
        error: null,
      };
    }
    expect(name).toBe("romiku_delete_record");
    expect(args).toEqual({ kind: "manual_task", record_id: "t" });
    await provider.delete("romiku_manual_tasks", { id: "t" });
    return { data: { ok: true }, error: null };
  });
  const screen = await render(
    <MemoryRouter>
      <CoreAdminContext dataProvider={provider}>
        <RomikuWorkbench />
      </CoreAdminContext>
    </MemoryRouter>,
  );
  await screen.getByRole("button", { name: "查看全部", exact: true }).click();
  await expect.element(screen.getByText(/^2 项待办/)).toBeVisible();
  await expect
    .element(screen.getByRole("button", { name: "更多操作 KEEP-QUOTE" }))
    .not.toBeInTheDocument();
  await expect
    .element(
      screen
        .getByRole("article")
        .filter({ hasText: "KEEP-QUOTE" })
        .getByRole("link", { name: "跟进" }),
    )
    .toHaveAttribute("href", "/quotes/q");
  await screen.getByRole("button", { name: "更多操作 DELETE-TASK" }).click();
  await screen.getByRole("menuitem", { name: "删除", exact: true }).click();
  await screen.getByRole("button", { name: "确认删除", exact: true }).click();
  await expect.element(screen.getByText(/^1 项待办/)).toBeVisible();
  expect(
    (await provider.getOne("romiku_quotes", { id: "q" })).data.document_number,
  ).toBe("KEEP-QUOTE");
});
for (const [kind, path, resource, items] of [
  ["quote", "/quotes", "romiku_quotes", "romiku_quote_items"],
  ["pi", "/pi", "romiku_pis", "romiku_pi_items"],
  ["order", "/orders", "romiku_orders", "romiku_order_items"],
  [
    "packing",
    "/packing-shipping",
    "romiku_packing_lists",
    "romiku_packing_items",
  ],
  [
    "production",
    "/production",
    "romiku_production_orders",
    "romiku_production_items",
  ],
  ["manual_task", "/calendar/tasks", "romiku_manual_tasks", "unused_items"],
] as const)
  it(`${kind} detail deletes and returns to its list`, async () => {
    const provider = withAtomicDocuments(
      fakeRestDataProvider({
        romiku_orders: [
          {
            id: "parent-order",
            document_number: "OD-PARENT",
            counterparty_snapshot: {},
          },
        ],
        romiku_production_orders: [],
        [resource]: [
          {
            id: "x",
            order_id: kind === "production" ? "parent-order" : null,
            document_number: "DETAIL-X",
            title: "DETAIL-X",
            status: "pending_quote",
            currency: "USD",
            counterparty_snapshot: {},
            terms_snapshot: {},
            bank_snapshot: {},
          },
        ],
        [items]: [],
        sales: [],
        romiku_payments: [],
      }),
    );
    rpc.mockImplementation(async (name, args) => {
      if (kind === "order" && name === "romiku_order_delete_preflight")
        return orderPreflight("x", "DETAIL-X");
      expect(name).toBe("romiku_delete_record");
      expect(args).toEqual({ kind, record_id: "x" });
      await provider.delete(resource, { id: "x" });
      return { data: { ok: true }, error: null };
    });
    const screen = await render(
      <MemoryRouter initialEntries={[`${path}/x`]}>
        <CoreAdminContext dataProvider={provider}>
          <Routes>
            <Route path={path} element={<p>RETURNED-TO-LIST</p>} />
            {romikuRoutes}
          </Routes>
        </CoreAdminContext>
      </MemoryRouter>,
    );
    await screen.getByRole("button", { name: "更多操作 DETAIL-X" }).click();
    await screen.getByRole("menuitem", { name: "删除", exact: true }).click();
    await screen
      .getByRole("button", {
        name: kind === "order" ? "删除订单及未执行生产单" : "确认删除",
        exact: true,
      })
      .click();
    await expect.element(screen.getByText("RETURNED-TO-LIST")).toBeVisible();
  });
