import { ProductionWorkbench } from "./ProductionWorkbench";
import { productionDraftSnapshot } from "./productionDraftSnapshot";
import { saveProductionWorkspace } from "./productionWorkspace";
import { hasAppDraft } from "../updates/drafts";
import { QueryClient } from "@tanstack/react-query";
import { OrderProductionPanel } from "./OrderProductionPanel";
import { beforeAll, expect, it, vi } from "vitest";

// These tests exercise the desktop table unless they request a phone viewport.
beforeAll(async () => {
  await page.viewport(1280, 900);
});
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { CoreAdminContext } from "ra-core";
import fakeRestDataProvider from "ra-data-fakerest";
import {
  MemoryRouter,
  Routes,
  Route,
  createMemoryRouter,
  RouterProvider,
} from "react-router";
import { FulfillmentDetail, FulfillmentList } from "./FulfillmentPages";
import { ProductionCreate } from "./ProductionCreate";
const { rpc, readAllocations, dueRpc } = vi.hoisted(() => ({
  rpc: vi.fn(),
  readAllocations: vi.fn(),
  dueRpc: vi.fn(),
}));
vi.mock("@/components/atomic-crm/providers/supabase/supabase", () => ({
  getSupabaseClient: () => ({
    rpc: (name: string, args: unknown) => {
      if (name === "romiku_workbench_due_snapshot") return dueRpc(args);
      if (name === "romiku_production_allocations")
        return readAllocations(args).then((data: unknown) => ({
          data,
          error: null,
        }));
      return rpc(name, args);
    },
  }),
}));
async function setup(
  create = false,
  panel = false,
  list = false,
  dataRouter = false,
  replaceOnly = false,
  allocated = false,
  customerId: string | null = "buyer",
) {
  dueRpc.mockReset();
  dueRpc.mockResolvedValue({
    data: {
      id: "p",
      document_number: "OD001-P01",
      factory_due_at: null,
      classification: "unclassified",
      revision: 0,
      needs_follow_up: false,
      next_follow_up_on: null,
    },
    error: null,
  });
  rpc.mockReset();
  rpc.mockResolvedValue({ data: { ok: true, id: "p" }, error: null });
  if (list)
    rpc.mockResolvedValue({
      data: {
        rows: [
          {
            id: "o",
            document_number: "OD001",
            document_date: "2026-10-04",
            customer_name: "Historical Buyer",
            production_count: 1,
            ongoing_count: 1,
            received_count: 0,
            cancelled_count: 0,
            effective_count: 1,
            latest_factory_due_at: null,
            latest_created_at: "2026-10-04",
          },
        ],
        total: 1,
      },
      error: null,
    });
  const provider = fakeRestDataProvider({
    romiku_suppliers: [],
    romiku_product_suppliers: [],
    romiku_formal_customers: [
      {
        id: "other",
        name: "Historical Buyer",
        marking_profile: { front_mark: { text: "Wrong customer" } },
      },
      {
        id: "buyer",
        name: "Current Buyer",
        marking_profile: {
          front_mark: { mode: "text", text: "ROMIKU FRONT" },
          side_mark: { mode: "text", text: "CARTON 01" },
          small_label: { mode: "text", text: "SG726" },
          labeling_requirements: "Do not copy this",
          production_requirements: "Do not copy this either",
        },
      },
    ],
    romiku_orders: [
      {
        id: "o",
        document_number: "OD001",
        updated_at: "2026-10-04",
        formal_customer_id: customerId,
        counterparty_snapshot: { company: "Historical Buyer" },
        production_defaults_snapshot: {
          schema_version: 2,
          initialized_at: "2026-10-04",
          source: { kind: "manual" },
          small_label: { mode: "text", text: "Made in China" },
        },
      },
    ],
    romiku_order_items: [
      {
        id: "s1",
        order_id: "o",
        sku: "SUN5",
        quantity: 100,
        product_snapshot: { name: "Lamp", specification: "Original" },
      },
      {
        id: "s2",
        order_id: "o",
        sku: "G03",
        quantity: 100,
        product_snapshot: { name: "Gel" },
      },
    ],
    romiku_production_orders: [
      {
        id: "p",
        order_id: "o",
        document_number: "OD001-P01",
        status: "pending",
        updated_at: "2026-10-04",
        marking_snapshot: {
          schema_version: 2,
          initialized_at: "2026-10-04",
          source: { kind: "order", id: "o" },
          small_label: { mode: "text", text: "Made in China" },
        },
      },
    ],
    romiku_production_items: [
      {
        id: "l1",
        order_id: "o",
        production_order_id: "p",
        source_order_item_id: "s1",
        sku: "SUN5",
        quantity: 10,
        product_snapshot: { name: "Lamp", specification: "Original" },
        packaging_snapshot: {},
        marking_override: { mode: "inherit" },
      },
      {
        id: "l2",
        order_id: "o",
        production_order_id: "p",
        source_order_item_id: "s2",
        sku: "G03",
        quantity: 20,
        product_snapshot: { name: "Gel" },
        packaging_snapshot: {},
        marking_override: {
          mode: "append",
          labels: [{ mode: "text", text: "Barcode" }],
        },
      },
    ],
  });
  readAllocations.mockReset();
  const sources = (
    await provider.getList("romiku_order_items", {
      pagination: { page: 1, perPage: 100 },
      sort: { field: "id", order: "ASC" },
      filter: {},
    })
  ).data;
  readAllocations.mockResolvedValue(
    sources.map((i) => ({
      ...i,
      ordered_quantity: 100,
      production_quantity: allocated && i.sku === "SUN5" ? 100 : 60,
      unallocated_quantity: allocated && i.sku === "SUN5" ? 0 : 40,
      allocations: [
        {
          id: "other",
          document_number: "OD001-P02",
          quantity: allocated && i.sku === "SUN5" ? 100 : 60,
        },
      ],
    })),
  );
  const parent = (await provider.getOne("romiku_orders", { id: "o" })).data;
  const getMany = vi.spyOn(provider, "getMany");
  if (replaceOnly) {
    const old = (await provider.getOne("romiku_production_items", { id: "l1" }))
      .data;
    await provider.update("romiku_production_items", {
      id: "l1",
      previousData: old,
      data: {
        marking_override: {
          mode: "replace",
          front_mark: { mode: "text", text: "PRIVATE FRONT" },
          labels: [],
          labeling_requirements: "Private placement",
        },
      },
    });
  }
  const cache = new QueryClient();
  const content = (
    <CoreAdminContext dataProvider={provider} queryClient={cache}>
      <Routes>
        <Route
          path="/orders/o"
          element={<OrderProductionPanel order={parent} />}
        />
        <Route
          path="/production"
          element={<FulfillmentList kind="production" />}
        />
        <Route path="/production/new" element={<ProductionCreate />} />
        <Route
          path="/production/:id"
          element={<FulfillmentDetail kind="production" />}
        />
      </Routes>
    </CoreAdminContext>
  );
  const initial = panel
    ? "/orders/o"
    : list
      ? "/production"
      : create
        ? "/production/new?order=o"
        : "/production/p";
  const router = createMemoryRouter([{ path: "*", element: content }], {
    initialEntries: ["/production", initial],
  });
  const screen = await render(
    dataRouter ? (
      <RouterProvider router={router} />
    ) : (
      <MemoryRouter initialEntries={[initial]}>{content}</MemoryRouter>
    ),
  );
  return { screen, provider, getMany, router, cache };
}
it("edits all products and common instructions in one session; Cancel performs no writes", async () => {
  const { screen } = await setup();
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByLabelText("产品规格 SUN5", { exact: true }).fill("Changed");
  await screen.getByLabelText("总数量 G03", { exact: true }).fill("30");
  await screen
    .getByLabelText("条形码 SUN5", { exact: true })
    .fill("0123456789012");
  await screen
    .getByRole("button", { name: "编辑统一要求", exact: true })
    .click();
  await screen
    .getByLabelText("订单要求", { exact: true })
    .fill("Protect cartons");
  await screen.getByRole("button", { name: "取消", exact: true }).click();
  expect(rpc).not.toHaveBeenCalled();
  await expect
    .element(screen.getByText("Original", { exact: true }))
    .toBeVisible();
  await expect
    .element(screen.getByRole("link", { name: "OD001", exact: true }))
    .toBeVisible();
  const customRow = screen.getByRole("row").filter({ hasText: "G03" });
  await expect.element(customRow).not.toHaveTextContent("Made in China");
  await customRow.getByText("⋯ 更多", { exact: true }).click();
  await screen.getByRole("button", { name: "其他特殊要求 G03" }).click();
  await expect
    .element(screen.getByText("Barcode", { exact: true }))
    .toBeVisible();
});
it("submits shared and multi-row changes once, retaining draft after server failure", async () => {
  const { screen } = await setup();
  rpc.mockResolvedValue({
    data: { ok: false, message: "生产单已被其他操作更新，请刷新后重新编辑。" },
    error: null,
  });
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByLabelText("产品规格 SUN5", { exact: true }).fill("Changed");
  await screen.getByLabelText("总数量 G03", { exact: true }).fill("30");
  await screen
    .getByLabelText("条形码 SUN5", { exact: true })
    .fill("0123456789012");
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  await expect
    .element(screen.getByRole("alert"))
    .toHaveTextContent("生产单已被其他操作更新");
  expect(rpc).toHaveBeenCalledOnce();
  const [name, args] = rpc.mock.calls[0];
  expect(name).toBe("romiku_save_production_workspace");
  expect(args.items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: "l1",
        barcode_number: "0123456789012",
        product_snapshot: expect.objectContaining({ specification: "Changed" }),
      }),
      expect.objectContaining({ id: "l2", quantity: 30 }),
    ]),
  );
  await expect
    .element(screen.getByLabelText("产品规格 SUN5", { exact: true }))
    .toHaveValue("Changed");
});
it("stages creation, locks Order and opens the whole draft before any write", async () => {
  const { screen } = await setup(true);
  await expect
    .element(screen.getByRole("link", { name: "OD001", exact: true }))
    .toBeVisible();
  expect(
    screen.getByRole("combobox", { name: "订单", exact: true }).query(),
  ).toBeNull();
  await screen.getByLabelText("选择 SUN5", { exact: true }).click();
  await screen
    .getByRole("button", { name: "下一步：编辑整张生产单", exact: true })
    .click();
  await expect
    .element(screen.getByLabelText("产品规格 SUN5", { exact: true }))
    .toBeVisible();
  expect(rpc).not.toHaveBeenCalled();
  await screen.getByRole("button", { name: "取消", exact: true }).click();
  await expect
    .element(screen.getByLabelText("选择 SUN5", { exact: true }))
    .toBeVisible();
  expect(rpc).not.toHaveBeenCalled();
});

it("shows parent business numbers and saved customer from the aggregate with one parent batch for the actual delivery date", async () => {
  const { screen, getMany } = await setup(false, false, true);
  await expect
    .element(screen.getByRole("link", { name: "OD001", exact: true }))
    .toBeVisible();
  await expect
    .element(screen.getByText("Historical Buyer", { exact: true }))
    .toBeVisible();
  await expect
    .element(screen.getByText("1 张生产单", { exact: true }))
    .toBeVisible();
  expect(
    screen.getByRole("link", { name: "o", exact: true }).query(),
  ).toBeNull();
  expect(getMany).toHaveBeenCalledWith("romiku_orders", { ids: ["o"] });
});
it("shows all Order children and previews sync targets; cancellation does not invoke a write", async () => {
  const { screen } = await setup(false, true);
  rpc.mockResolvedValue({
    data: {
      ok: true,
      token: "version",
      source_snapshot: { production_requirements: "Saved Order instructions" },
      order_document_number: "OD001",
      productions: [{ id: "p", document_number: "OD001-P01" }],
    },
    error: null,
  });
  await expect
    .element(screen.getByRole("link", { name: "P01", exact: true }))
    .toBeVisible();
  await expect
    .element(screen.getByRole("link", { name: "+ 新建生产单", exact: true }))
    .toHaveAttribute("href", "/production/new?order=o");
  await screen
    .getByRole("button", { name: "将订单当前统一要求同步到未完成生产单" })
    .click();
  await expect
    .element(screen.getByRole("alertdialog"))
    .toHaveTextContent("OD001-P01");
  await screen.getByRole("button", { name: "取消同步" }).click();
  expect(rpc).toHaveBeenCalledExactlyOnceWith(
    "romiku_sync_order_production_defaults",
    { source_order_id: "o", expected: null },
  );
});

it("blocks history Back until the editing session is explicitly discarded", async () => {
  const { screen, router } = await setup(false, false, false, true);
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen
    .getByLabelText("产品规格 SUN5", { exact: true })
    .fill("Keep my draft");
  await router.navigate(-1);
  await expect
    .element(
      screen.getByRole("alertdialog", { name: "尚有未保存的生产单修改" }),
    )
    .toBeVisible();
  await screen.getByRole("button", { name: "继续编辑", exact: true }).click();
  await expect
    .element(screen.getByLabelText("产品规格 SUN5", { exact: true }))
    .toHaveValue("Keep my draft");
  expect(rpc).not.toHaveBeenCalled();
});
it("shows resolved custom marks for replace-only overrides without falsely claiming inheritance", async () => {
  const { screen } = await setup(false, false, false, false, true);
  await screen
    .getByRole("row")
    .filter({ hasText: "SUN5" })
    .getByText("⋯ 更多", { exact: true })
    .click();
  await screen
    .getByRole("button", { name: "其他特殊要求 SUN5", exact: true })
    .click();
  await expect
    .element(screen.getByText("PRIVATE FRONT", { exact: true }))
    .toBeVisible();
  await expect
    .element(screen.getByText("Private placement", { exact: true }))
    .toBeVisible();
  await expect
    .element(screen.getByText("使用产品独立要求", { exact: true }))
    .toBeVisible();
});

it("defaults partial allocation to remaining and disables only fully allocated products", async () => {
  const { screen } = await setup(true, false, false, false, false, true);
  await expect
    .element(screen.getByLabelText("选择 SUN5", { exact: true }))
    .toBeDisabled();
  await expect
    .element(screen.getByText("已全部安排", { exact: true }))
    .toBeVisible();
  await screen.getByLabelText("选择 G03", { exact: true }).click();
  await expect
    .element(screen.getByLabelText("生产数量 G03", { exact: true }))
    .toHaveValue(40);
  await expect
    .element(screen.getByLabelText("生产数量 G03", { exact: true }))
    .toHaveAttribute("max", "40");
  await screen.getByText("查看生产安排 G03", { exact: true }).click();
  await expect
    .element(screen.getByRole("link", { name: "OD001-P02", exact: true }))
    .toHaveAttribute("href", "/production/other");
  await screen.getByLabelText("生产数量 G03", { exact: true }).fill("41");
  await screen
    .getByRole("button", { name: "下一步：编辑整张生产单", exact: true })
    .click();
  await expect.element(screen.getByRole("alert")).toHaveTextContent("剩余");
  expect(rpc).not.toHaveBeenCalled();
});
it("shared instructions remain a summary during product editing until explicitly opened", async () => {
  const { screen } = await setup();
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  expect(screen.getByLabelText("正唛文字", { exact: true }).query()).toBeNull();
  expect(screen.getByLabelText("订单要求", { exact: true }).query()).toBeNull();
  await screen
    .getByRole("button", { name: "编辑统一要求", exact: true })
    .click();
  await expect
    .element(screen.getByLabelText("小标签格式文字", { exact: true }))
    .toHaveValue("Made in China");
  expect(screen.getByLabelText("正唛文字", { exact: true }).query()).toBeNull();
  await screen
    .getByLabelText("正唛显示方式", { exact: true })
    .selectOptions("text");
  await expect
    .element(screen.getByLabelText("正唛文字", { exact: true }))
    .toBeVisible();
  await screen
    .getByLabelText("正唛显示方式", { exact: true })
    .selectOptions("image");
  expect(screen.getByLabelText("正唛文字", { exact: true }).query()).toBeNull();
  await expect
    .element(screen.getByLabelText("正唛图片", { exact: true }))
    .toBeVisible();
  await screen
    .getByLabelText("正唛显示方式", { exact: true })
    .selectOptions("none");
  expect(screen.getByLabelText("正唛图片", { exact: true }).query()).toBeNull();
  await screen.getByRole("button", { name: "取消", exact: true }).click();
});
it("shows a detailed server blocker and cannot confirm excess", async () => {
  const { screen } = await setup();
  rpc.mockResolvedValue({
    data: {
      ok: false,
      code: "OVER_ASSIGNED",
      message: "生产安排超过订单数量，请调整本次数量后保存。",
      dependencies: [
        {
          sku: "SUN5",
          ordered_quantity: 100,
          other_quantity: 60,
          this_quantity: 50,
          total_quantity: 110,
          excess_quantity: 10,
          allocations: [
            { id: "other", document_number: "OD001-P02", quantity: 60 },
          ],
        },
      ],
    },
    error: null,
  });
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen.getByLabelText("总数量 SUN5", { exact: true }).fill("50");
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  await expect
    .element(screen.getByRole("alert"))
    .toHaveTextContent("其他生产单已安排：60");
  await expect.element(screen.getByRole("alert")).toHaveTextContent("超出：10");
  expect(
    screen.getByRole("button", { name: "确认超量并保存" }).query(),
  ).toBeNull();
  expect(rpc.mock.calls[0][1].header).not.toHaveProperty("allow_overassigned");
});

it("clears a selected product when refreshed allocations consume its remaining quantity", async () => {
  const { screen, cache } = await setup(true);
  await screen.getByLabelText("选择 SUN5", { exact: true }).click();
  readAllocations.mockResolvedValue([
    {
      id: "s1",
      sku: "SUN5",
      ordered_quantity: 100,
      production_quantity: 100,
      unallocated_quantity: 0,
      allocations: [
        { id: "other", document_number: "OD001-P02", quantity: 100 },
      ],
    },
  ]);
  await cache.invalidateQueries({ queryKey: ["production-allocations"] });
  await expect
    .element(screen.getByLabelText("选择 SUN5", { exact: true }))
    .toBeDisabled();
  await expect
    .element(screen.getByLabelText("选择 SUN5", { exact: true }))
    .not.toBeChecked();
  await expect
    .element(
      screen.getByRole("button", {
        name: "下一步：编辑整张生产单",
        exact: true,
      }),
    )
    .toBeDisabled();
});

it("returns shared requirements to read-only summary after a successful save", async () => {
  const { screen } = await setup();
  await screen
    .getByRole("button", { name: "编辑统一要求", exact: true })
    .click();
  await screen
    .getByLabelText("订单要求", { exact: true })
    .fill("Saved common requirements");
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  await expect
    .element(screen.getByRole("status"))
    .toHaveTextContent("整张生产单已保存");
  expect(screen.getByLabelText("订单要求", { exact: true }).query()).toBeNull();
  await expect
    .element(screen.getByRole("button", { name: "编辑统一要求", exact: true }))
    .toBeVisible();
});

it("saves and clears existing factory dates only through the versioned control", async () => {
  const { screen } = await setup();
  let due: string | null = null,
    revision = 0;
  dueRpc.mockImplementation(async () => ({
    data: {
      id: "p",
      document_number: "OD001-P01",
      factory_due_at: due,
      classification: due ? "confirmed" : "unclassified",
      revision,
      needs_follow_up: false,
      next_follow_up_on: null,
    },
    error: null,
  }));
  rpc.mockImplementation(async (name, args) => {
    expect(name).toBe("romiku_workbench_action");
    expect(args.p_revision).toBe(revision);
    due =
      args.p_payload.date_mode === "clear"
        ? null
        : args.p_payload.date + "T15:59:59.999Z";
    revision++;
    return { data: { ok: true }, error: null };
  });
  await screen
    .getByLabelText("工厂交货日期", { exact: true })
    .fill("2026-10-25");
  await screen.getByRole("button", { name: "保存日期", exact: true }).click();
  await expect.poll(() => due).toBe("2026-10-25T15:59:59.999Z");
  await screen.getByText("更多设置", { exact: true }).click();
  await screen
    .getByRole("button", { name: "清除已保存日期", exact: true })
    .click();
  await screen
    .getByRole("button", { name: "确认清除日期", exact: true })
    .click();
  await expect.poll(() => due).toBeNull();
  expect(
    rpc.mock.calls.filter(
      ([name]) => name === "romiku_save_production_workspace",
    ),
  ).toHaveLength(0);
});

it("rejects an invalid factory due date before sending a partial workspace", async () => {
  rpc.mockReset();
  await expect(
    saveProductionWorkspace({ id: "p", factory_due_at: "10" }, [], {}),
  ).rejects.toThrow("工厂交期格式无效，请重新选择日期。");
  expect(rpc).not.toHaveBeenCalled();
});

it("edits only the product small label in the whole session; cancel restores and save refreshes final text", async () => {
  const { screen, provider } = await setup();
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen
    .getByRole("row")
    .filter({ hasText: "SUN5" })
    .getByText("⋯ 更多", { exact: true })
    .click();
  await screen
    .getByRole("button", { name: "其他特殊要求 SUN5", exact: true })
    .click();
  await screen.getByLabelText("产品小标签适用方式").selectOptions("override");
  await screen.getByLabelText("产品小标签文字").fill("Barcode SUN5");
  await expect
    .element(screen.getByRole("row").filter({ hasText: "SUN5" }))
    .not.toHaveTextContent("Barcode SUN5");
  await screen.getByRole("button", { name: "取消", exact: true }).click();
  expect(rpc).not.toHaveBeenCalled();
  await expect
    .element(screen.getByRole("row").filter({ hasText: "SUN5" }))
    .not.toHaveTextContent("Barcode SUN5");
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen
    .getByRole("row")
    .filter({ hasText: "SUN5" })
    .getByText("⋯ 更多", { exact: true })
    .click();
  await screen
    .getByRole("button", { name: "其他特殊要求 SUN5", exact: true })
    .click();
  await screen.getByLabelText("产品小标签适用方式").selectOptions("override");
  await screen.getByLabelText("产品小标签文字").fill("Barcode SUN5");
  rpc.mockImplementation(async (_name, args) => {
    for (const line of args.items) {
      const previousData = (
        await provider.getOne("romiku_production_items", { id: line.id })
      ).data;
      await provider.update("romiku_production_items", {
        id: line.id,
        previousData,
        data: { marking_override: line.marking_override },
      });
    }
    return { data: { ok: true, id: "p" }, error: null };
  });
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  await expect.element(screen.getByText("整张生产单已保存。")).toBeVisible();
  await expect
    .element(screen.getByRole("row").filter({ hasText: "SUN5" }))
    .not.toHaveTextContent("Barcode SUN5");
  expect(
    (await provider.getOne("romiku_production_items", { id: "l1" })).data
      .marking_override.field_overrides.small_label.mark.text,
  ).toBe("Barcode SUN5");
});

it("removing an independent image label switches the field to none and remains saveable", async () => {
  const { screen } = await setup();
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  await screen
    .getByRole("row")
    .filter({ hasText: "SUN5" })
    .getByText("⋯ 更多", { exact: true })
    .click();
  await screen
    .getByRole("button", { name: "其他特殊要求 SUN5", exact: true })
    .click();
  await screen.getByLabelText("产品小标签适用方式").selectOptions("override");
  await screen.getByLabelText("产品小标签显示方式").selectOptions("image");
  await screen.getByRole("button", { name: "移除图片", exact: true }).click();
  await expect
    .element(screen.getByLabelText("产品小标签适用方式"))
    .toHaveValue("none");
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  expect(
    rpc.mock.calls.at(-1)?.[1].items[0].marking_override.field_overrides
      .small_label,
  ).toEqual({ mode: "none" });
});

it("keeps creation defaults clean and tracks selection reversibly across workflow stages", async () => {
  const { screen } = await setup(true);
  await expect
    .element(screen.getByLabelText("选择 SUN5", { exact: true }))
    .toBeVisible();
  expect(hasAppDraft()).toBe(false);
  await screen.getByLabelText("选择 SUN5", { exact: true }).click();
  expect(hasAppDraft()).toBe(true);
  await screen.getByLabelText("选择 SUN5", { exact: true }).click();
  expect(hasAppDraft()).toBe(false);
  await screen.getByLabelText("选择 SUN5", { exact: true }).click();
  await screen
    .getByRole("button", { name: "下一步：编辑整张生产单", exact: true })
    .click();
  expect(hasAppDraft()).toBe(true);
  await screen.getByRole("button", { name: "取消", exact: true }).click();
  expect(hasAppDraft()).toBe(true);
  await screen.getByLabelText("选择 SUN5", { exact: true }).click();
  expect(hasAppDraft()).toBe(false);
});

it("treats numeric and null-empty reverts as clean, and cancel clears real changes", async () => {
  const { screen } = await setup();
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  expect(hasAppDraft()).toBe(false);
  await screen.getByLabelText("总数量 SUN5", { exact: true }).fill("11");
  expect(hasAppDraft()).toBe(true);
  await screen.getByLabelText("总数量 SUN5", { exact: true }).fill("10.0");
  expect(hasAppDraft()).toBe(false);
  await screen.getByLabelText("产品规格 G03", { exact: true }).fill("draft");
  expect(hasAppDraft()).toBe(true);
  await screen.getByLabelText("产品规格 G03", { exact: true }).fill("");
  expect(hasAppDraft()).toBe(false);
  await screen.getByLabelText("产品规格 SUN5", { exact: true }).fill("draft");
  await screen.getByRole("button", { name: "取消", exact: true }).click();
  expect(hasAppDraft()).toBe(false);
});

it("keeps the editing baseline and local draft stable through a background refetch", async () => {
  const { screen, provider, cache } = await setup();
  await screen.getByRole("button", { name: "编辑", exact: true }).click();
  const previousData = (
    await provider.getOne("romiku_production_items", { id: "l1" })
  ).data;
  await provider.update("romiku_production_items", {
    id: "l1",
    previousData,
    data: {
      updated_at: "later",
      product_snapshot: { name: "Lamp", specification: "Server update" },
    },
  });
  await cache.invalidateQueries();
  await expect
    .element(screen.getByLabelText("产品规格 SUN5", { exact: true }))
    .toHaveValue("Original");
  expect(hasAppDraft()).toBe(false);
  await screen
    .getByLabelText("产品规格 SUN5", { exact: true })
    .fill("Local update");
  await cache.invalidateQueries();
  await expect
    .element(screen.getByLabelText("产品规格 SUN5", { exact: true }))
    .toHaveValue("Local update");
  expect(hasAppDraft()).toBe(true);
  await screen
    .getByLabelText("产品规格 SUN5", { exact: true })
    .fill("Original");
  expect(hasAppDraft()).toBe(false);
});

it("does not register a fresh workbench or a clean save in flight as an unsaved change", async () => {
  rpc.mockReset();
  let complete!: (value: unknown) => void;
  rpc.mockImplementation(
    () =>
      new Promise((resolve) => {
        complete = resolve;
      }),
  );
  readAllocations.mockResolvedValue([]);
  const screen = await render(
    <MemoryRouter>
      <CoreAdminContext
        dataProvider={fakeRestDataProvider({})}
        queryClient={new QueryClient()}
      >
        <ProductionWorkbench
          record={{ id: "new", status: "pending_send" }}
          items={[]}
          order={{ id: "o" }}
          isNew
          onSaved={async () => {}}
        />
      </CoreAdminContext>
    </MemoryRouter>,
  );
  expect(hasAppDraft()).toBe(false);
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  await expect.poll(() => rpc.mock.calls.length).toBe(1);
  expect(hasAppDraft()).toBe(false);
  complete({ data: { ok: false, message: "Validation failed" }, error: null });
  await expect
    .element(screen.getByRole("alert"))
    .toHaveTextContent("Validation failed");
  expect(hasAppDraft()).toBe(false);
});

it("clears the parent creation registration immediately after commit, before refresh finishes", async () => {
  const { screen, cache } = await setup(true);
  await screen.getByLabelText("选择 SUN5", { exact: true }).click();
  await screen
    .getByRole("button", { name: "下一步：编辑整张生产单", exact: true })
    .click();
  let refresh!: () => void;
  vi.spyOn(cache, "invalidateQueries").mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        refresh = resolve;
      }),
  );
  await screen.getByRole("button", { name: "保存", exact: true }).click();
  await expect.poll(() => rpc.mock.calls.length).toBe(1);
  await expect.poll(hasAppDraft).toBe(false);
  refresh();
});

it("compares only editable production data and ignores metadata, generated IDs and equivalent values", () => {
  const header = {
    id: "p",
    notes: null,
    marking_snapshot: {
      source: { kind: "order", copied_at: "old" },
      additional_labels: [{ id: "old-label", text: "Keep", mode: "text" }],
    },
  };
  const line = {
    id: "temporary",
    source_order_item_id: "s",
    quantity: 10,
    product_snapshot: {},
    packaging_snapshot: { carton_qty: 2 },
    marking_override: { mode: "inherit" },
  };
  const changedMetadata = {
    ...header,
    updated_at: "later",
    notes: "",
    marking_snapshot: {
      ...header.marking_snapshot,
      source: { kind: "order", copied_at: "later" },
      additional_labels: [{ id: "new-label", text: "Keep", mode: "text" }],
    },
  };
  const equivalentLine = {
    ...line,
    id: "persisted",
    isNew: false,
    updated_at: "later",
    quantity: "10.00",
    product_snapshot: { specification: null },
    packaging_snapshot: { cartons: "2.0" },
    marking_override: { field_overrides: { small_label: { mode: "inherit" } } },
  };
  expect(productionDraftSnapshot(header, [line])).toBe(
    productionDraftSnapshot(changedMetadata, [equivalentLine]),
  );
  expect(
    productionDraftSnapshot(header, [{ ...line, barcode_number: "0123" }]),
  ).not.toBe(productionDraftSnapshot(header, [line]));
});

it("protects the selected creation draft when leaving the otherwise untouched workbench", async () => {
  const { screen, router } = await setup(true, false, false, true);
  await screen.getByLabelText("选择 SUN5", { exact: true }).click();
  await screen
    .getByRole("button", { name: "下一步：编辑整张生产单", exact: true })
    .click();
  await router.navigate(-1);
  await expect
    .element(
      screen.getByRole("alertdialog", { name: "尚有未保存的生产单修改" }),
    )
    .toBeVisible();
  await screen.getByRole("button", { name: "继续编辑", exact: true }).click();
  expect(hasAppDraft()).toBe(true);
});

it("retains creation draft registration if allocations refetch after entering the workbench", async () => {
  const { screen, cache } = await setup(true);
  await screen.getByLabelText("选择 SUN5", { exact: true }).click();
  await screen
    .getByRole("button", { name: "下一步：编辑整张生产单", exact: true })
    .click();
  readAllocations.mockResolvedValue([]);
  await cache.invalidateQueries({ queryKey: ["production-allocations"] });
  // Allow the query notification and Create's selection-pruning effect to settle.
  await new Promise((resolve) => setTimeout(resolve, 50));
  await expect
    .element(screen.getByLabelText("产品规格 SUN5", { exact: true }))
    .toHaveValue("Original");
  expect(hasAppDraft()).toBe(true);
});

it("selects a product by typing its quantity and can select all open products at once", async () => {
  // Arrange
  const { screen } = await setup(true);
  await expect
    .element(screen.getByLabelText("选择 G03", { exact: true }))
    .not.toBeChecked();

  // Act
  await screen.getByLabelText("生产数量 G03", { exact: true }).fill("12");

  // Assert
  await expect
    .element(screen.getByLabelText("选择 G03", { exact: true }))
    .toBeChecked();
  await screen.getByLabelText("生产数量 G03", { exact: true }).fill("");
  await expect
    .element(screen.getByLabelText("选择 G03", { exact: true }))
    .not.toBeChecked();
  await screen.getByLabelText(/全选还没安排完的产品/).click();
  await expect
    .element(screen.getByLabelText("生产数量 SUN5", { exact: true }))
    .toHaveValue(40);
  await expect
    .element(screen.getByLabelText("生产数量 G03", { exact: true }))
    .toHaveValue(40);
  await expect.element(screen.getByText("已选 2 个产品")).toBeVisible();
});

it("works out the carton count from quantity and per-carton until cartons are typed by hand", async () => {
  // Arrange
  const { screen } = await setup();
  await screen.getByRole("button", { name: "编辑", exact: true }).click();

  // Act
  await screen.getByLabelText("装箱数 SUN5", { exact: true }).fill("4");

  // Assert
  await expect
    .element(screen.getByLabelText("箱数 SUN5", { exact: true }))
    .toHaveValue(3);
  await screen.getByLabelText("箱数 SUN5", { exact: true }).fill("5");
  await screen.getByLabelText("装箱数 SUN5", { exact: true }).fill("2");
  await expect
    .element(screen.getByLabelText("箱数 SUN5", { exact: true }))
    .toHaveValue(5);
});

it("fills blank specifications from the order and blank names from the library, never from library specs", async () => {
  // Arrange
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            url.startsWith("/api/product-catalog")
              ? {
                  result: url.includes("G03")
                    ? [
                        {
                          _id: "g03",
                          sku: "G03",
                          isPublished: true,
                          name: { zh: "甲油胶" },
                          parameters: [
                            {
                              label: { zh: "参数" },
                              value: { zh: "CMS 15ml" },
                            },
                          ],
                        },
                      ]
                    : [],
                }
              : { images: {} },
          ),
        ),
      ),
    ),
  );
  const { screen } = await setup();
  const allocations = await readAllocations({ source_order_id: "o" });
  readAllocations.mockResolvedValue(
    (allocations ?? []).map((i: { sku: string; product_snapshot: object }) =>
      i.sku === "G03"
        ? {
            ...i,
            product_snapshot: {
              ...i.product_snapshot,
              specification: "订单规格 15ml",
            },
          }
        : i,
    ),
  );
  await screen.getByRole("button", { name: "编辑", exact: true }).click();

  // Act
  await screen
    .getByRole("button", { name: "从产品库补全空白的名称、规格、图片" })
    .click();

  // Assert
  await expect
    .element(screen.getByLabelText("产品规格 G03", { exact: true }))
    .toHaveValue("订单规格 15ml");
  await expect
    .element(screen.getByLabelText("产品名称 G03", { exact: true }))
    .toHaveValue("Gel");
  await expect
    .element(screen.getByLabelText("产品规格 SUN5", { exact: true }))
    .toHaveValue("Original");
  vi.unstubAllGlobals();
});

const clickAction = (name: string) =>
  page.getByRole("button", { name, exact: true }).click();
const field = (name: string) => page.getByLabelText(name, { exact: true });

it("imports only the linked customer's front and side marks into a new draft, retaining order labels and manual notes", async () => {
  await setup(true);
  await field("选择 SUN5").click();
  await clickAction("下一步：编辑整张生产单");
  await clickAction("编辑统一要求");
  await field("订单要求").fill("Keep this");
  await clickAction("导入客户唛头");
  await expect.element(field("正唛文字")).toHaveValue("ROMIKU FRONT");
  await expect.element(field("侧唛文字")).toHaveValue("CARTON 01");
  await expect.element(field("小标签格式文字")).toHaveValue("Made in China");
  await expect.element(field("贴标要求")).toHaveValue("");
  await expect.element(field("订单要求")).toHaveValue("Keep this");
  expect(rpc).not.toHaveBeenCalled();
  await clickAction("保存");
  await expect
    .poll(() => rpc.mock.calls[0]?.[1]?.header.marking_snapshot)
    .toMatchObject({
      front_mark: { text: "ROMIKU FRONT" },
      side_mark: { text: "CARTON 01" },
      small_label: { text: "Made in China" },
      production_requirements: "Keep this",
    });
});

it("confirms label replacement, respects cancellation and saves the label without touching a manual mark or item override", async () => {
  await setup();
  await clickAction("编辑统一要求");
  await field("正唛显示方式").selectOptions("text");
  await field("正唛文字").fill("Local front");
  await clickAction("导入客户小标签");
  await clickAction("取消导入");
  await expect.element(field("小标签格式文字")).toHaveValue("Made in China");
  await clickAction("导入客户小标签");
  await clickAction("确认覆盖");
  await expect.element(field("小标签格式文字")).toHaveValue("SG726");
  await expect.element(field("正唛文字")).toHaveValue("Local front");
  expect(rpc).not.toHaveBeenCalled();
  await clickAction("保存");
  await expect
    .poll(() => rpc.mock.calls[0]?.[1])
    .toMatchObject({
      header: {
        marking_snapshot: {
          front_mark: { text: "Local front" },
          small_label: { text: "SG726" },
        },
      },
      items: expect.arrayContaining([
        expect.objectContaining({
          id: "l2",
          marking_override: expect.objectContaining({
            mode: "append",
            labels: [expect.objectContaining({ text: "Barcode" })],
          }),
        }),
      ]),
    });
});

it("re-reads customer data, skips missing fields and never clears the other half of a mark", async () => {
  const { provider } = await setup();
  await clickAction("编辑");
  await clickAction("导入客户唛头");
  await expect.element(field("侧唛文字")).toHaveValue("CARTON 01");
  const previousData = (
    await provider.getOne("romiku_formal_customers", { id: "buyer" })
  ).data;
  await provider.update("romiku_formal_customers", {
    id: "buyer",
    previousData,
    data: {
      marking_profile: {},
      requirements: { shipping_marks: "Revised front" },
    },
  });
  await clickAction("导入客户唛头");
  await clickAction("确认覆盖");
  await expect.element(field("正唛文字")).toHaveValue("Revised front");
  await expect.element(field("侧唛文字")).toHaveValue("CARTON 01");
  await clickAction("导入客户小标签");
  await expect
    .element(page.getByText("该客户暂未保存小标签资料"))
    .toBeVisible();
  await expect.element(field("小标签格式文字")).toHaveValue("Made in China");
  await clickAction("取消");
  await clickAction("编辑统一要求");
  await expect.element(field("正唛显示方式")).toHaveValue("none");
  expect(rpc).not.toHaveBeenCalled();
});
it("never looks up a similarly named customer when the order is unlinked", async () => {
  await setup(false, false, false, false, false, false, null);
  await clickAction("编辑");
  await expect
    .element(page.getByRole("button", { name: "导入客户唛头" }))
    .toBeDisabled();
  await expect
    .element(page.getByRole("button", { name: "导入客户小标签" }))
    .toBeDisabled();
  await expect.element(page.getByText(/订单未关联正式客户/)).toBeVisible();
});

it("keeps valid customer image references, ignores inactive marks and allows opting out of a label", async () => {
  const { provider } = await setup();
  const previousData = (
    await provider.getOne("romiku_formal_customers", { id: "buyer" })
  ).data;
  const image = {
    bucket: "romiku-marking-assets",
    path: "customer/front.png",
    mime_type: "image/png",
    size: 121,
    name: "front.png",
  };
  await provider.update("romiku_formal_customers", {
    id: "buyer",
    previousData,
    data: {
      marking_profile: {
        front_mark: { mode: "image", image_asset: image },
        side_mark: { mode: "none", text: "inactive" },
        small_label: {
          mode: "image",
          image_asset: { ...image, path: "customer/label.png" },
        },
      },
    },
  });
  await clickAction("编辑统一要求");
  await field("小标签格式显示方式").selectOptions("none");
  await clickAction("导入客户唛头");
  await expect.element(field("正唛显示方式")).toHaveValue("image");
  await expect.element(field("侧唛显示方式")).toHaveValue("none");
  await expect.element(field("小标签格式显示方式")).toHaveValue("none");
  await clickAction("导入客户小标签");
  await clickAction("确认覆盖");
  await expect.element(field("小标签格式显示方式")).toHaveValue("image");
  await clickAction("保存");
  await expect
    .poll(() => rpc.mock.calls[0]?.[1]?.header.marking_snapshot)
    .toMatchObject({
      front_mark: { mode: "image", image_asset: image },
      small_label: {
        mode: "image",
        image_asset: { path: "customer/label.png" },
      },
    });
});

it("keeps the existing label on a failed customer read and allows retry", async () => {
  const { provider } = await setup();
  await clickAction("编辑统一要求");
  vi.spyOn(provider, "getOne").mockRejectedValueOnce(new Error("Offline"));
  await clickAction("导入客户小标签");
  await expect.element(page.getByText(/无法读取客户档案/)).toBeVisible();
  await expect.element(field("小标签格式文字")).toHaveValue("Made in China");
  await clickAction("导入客户小标签");
  await clickAction("确认覆盖");
  await expect.element(field("小标签格式文字")).toHaveValue("SG726");
});

it("phone product respects production edit mode", async () => {
  await page.viewport(390, 844);
  try {
    const { screen } = await setup();
    await screen.getByRole("button", { name: "展开明细 G03" }).click();
    await screen.getByRole("button", { name: "编辑", exact: true }).click();
    await screen.getByRole("button", { name: "编辑明细 G03" }).click();
    await screen.getByLabelText("总数量 G03", { exact: true }).fill("30");
    await screen.getByRole("button", { name: "完成编辑" }).click();
    await expect
      .element(screen.getByRole("button", { name: "编辑明细 G03" }))
      .toHaveTextContent("30");
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({
      data: { ok: false, message: "测试冲突" },
      error: null,
    });
    await screen.getByRole("button", { name: "编辑明细 G03" }).click();
    await screen.getByRole("button", { name: "保存整单" }).click();
    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("测试冲突");
    expect(rpc).toHaveBeenCalledOnce();
    expect(rpc.mock.calls[0][1].items).toContainEqual(
      expect.objectContaining({ id: "l2", quantity: 30 }),
    );
    await screen.getByRole("button", { name: "编辑明细 G03" }).click();
    await expect
      .element(screen.getByLabelText("总数量 G03", { exact: true }))
      .toHaveValue(30);
  } finally {
    await page.viewport(1280, 900);
  }
});
