import { beforeEach, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { CoreAdminContext } from "ra-core";
import fakeRestDataProvider from "ra-data-fakerest";
import { withAtomicDocuments } from "../commercial/tests/withAtomicDocuments";
beforeEach(() => sessionStorage.clear());
import { InlineOrderDeliveryDate } from "./InlineOrderDeliveryDate";

it("opens immediately and saves only the Shanghai delivery date through the existing provider", async () => {
  const record = {
    id: "qa",
    expected_delivery_at: "2026-11-10T08:00:00Z",
    document_date: "2026-10-01",
    total: 7370,
  };
  const provider = withAtomicDocuments(
    fakeRestDataProvider({ romiku_orders: [record], romiku_order_items: [] }),
  );
  const update = vi.spyOn(provider, "documentSave");
  const screen = await render(
    <CoreAdminContext dataProvider={provider}>
      <InlineOrderDeliveryDate record={record} />
    </CoreAdminContext>,
  );
  await screen.getByRole("button", { name: "交期 qa" }).click();
  await screen.getByRole("button", { name: "打开预计交期日历" }).click();
  await screen.getByRole("button", { name: "2026-11-20", exact: true }).click();
  expect(update).not.toHaveBeenCalled();
  await screen.getByRole("button", { name: "保存交期", exact: true }).click();
  expect(update).toHaveBeenCalledWith(
    expect.objectContaining({
      kind: "order",
      documentId: "qa",
      expectedRevision: 1,
      header: { expected_delivery_at: "2026-11-20T08:00:00.000Z" },
      items: null,
    }),
  );
  await expect
    .element(screen.getByRole("button", { name: "交期 qa" }))
    .toBeVisible();
});
it("retains an unsaved selection on failure and cancels without another write", async () => {
  const provider = withAtomicDocuments(
    fakeRestDataProvider({
      romiku_orders: [{ id: "qa", expected_delivery_at: null }],
      romiku_order_items: [],
    }),
  );
  const update = vi
    .spyOn(provider, "documentSave")
    .mockRejectedValue(Object.assign(new Error("拒绝保存"), { code: "42501" }));
  const screen = await render(
    <CoreAdminContext dataProvider={provider}>
      <InlineOrderDeliveryDate
        record={{ id: "qa", expected_delivery_at: null }}
      />
    </CoreAdminContext>,
  );
  await screen.getByRole("button", { name: "交期 qa" }).click();
  await screen.getByRole("button", { name: "打开预计交期日历" }).click();
  await screen.getByLabelText("日历年份").selectOptions("2026");
  await screen.getByLabelText("日历月份").selectOptions("12");
  await screen.getByRole("button", { name: "2026-12-01", exact: true }).click();
  await screen.getByRole("button", { name: "保存交期", exact: true }).click();
  await expect.element(screen.getByRole("alert")).toHaveTextContent("拒绝保存");
  await expect
    .element(screen.getByLabelText("预计交期", { exact: true }))
    .toHaveValue("2026-12-01");
  await screen.getByRole("button", { name: "取消", exact: true }).click();
  expect(update).toHaveBeenCalledTimes(1);
  await expect
    .element(screen.getByRole("button", { name: "交期 qa" }))
    .toHaveTextContent("—");
});

it("rejects a field changed by another user without issuing a write", async () => {
  const provider = withAtomicDocuments(
    fakeRestDataProvider({
      romiku_orders: [
        { id: "qa", expected_delivery_at: "2026-12-02T00:00:00Z" },
      ],
      romiku_order_items: [],
    }),
  );
  const save = vi.spyOn(provider, "documentSave");
  const screen = await render(
    <CoreAdminContext dataProvider={provider}>
      <InlineOrderDeliveryDate
        record={{ id: "qa", expected_delivery_at: null }}
      />
    </CoreAdminContext>,
  );
  await screen.getByRole("button", { name: "交期 qa" }).click();
  await screen.getByRole("button", { name: "打开预计交期日历" }).click();
  await screen.getByLabelText("日历年份").selectOptions("2026");
  await screen.getByLabelText("日历月份").selectOptions("12");
  await screen.getByRole("button", { name: "2026-12-01", exact: true }).click();
  await screen.getByRole("button", { name: "保存交期", exact: true }).click();
  await expect
    .element(screen.getByRole("alert"))
    .toHaveTextContent("已由其他用户修改");
  expect(save).not.toHaveBeenCalled();
  await expect
    .element(screen.getByLabelText("预计交期", { exact: true }))
    .toHaveValue("2026-12-01");
});

it("records an actual delivery date next to the kept expected date and shows the delay", async () => {
  const record = {
    id: "qa",
    document_number: "OD-LATE",
    status: "ready_to_ship",
    expected_delivery_at: "2026-12-08T00:00:00Z",
    actual_delivery_at: null,
  };
  const provider = withAtomicDocuments(
    fakeRestDataProvider({ romiku_orders: [record], romiku_order_items: [] }),
  );
  const save = vi.spyOn(provider, "documentSave");
  const screen = await render(
    <CoreAdminContext dataProvider={provider}>
      <InlineOrderDeliveryDate record={record} />
    </CoreAdminContext>,
  );
  await screen.getByRole("button", { name: "交期 OD-LATE" }).click();
  await screen.getByRole("button", { name: "打开实际送货日期日历" }).click();
  await screen.getByLabelText("日历年份").selectOptions("2026");
  await screen.getByLabelText("日历月份").selectOptions("12");
  await screen.getByRole("button", { name: "2026-12-10", exact: true }).click();
  await screen.getByRole("button", { name: "保存交期", exact: true }).click();
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({
      header: { actual_delivery_at: "2026-12-09T16:00:00.000Z" },
    }),
  );
  const screen2 = await render(
    <CoreAdminContext dataProvider={provider}>
      <InlineOrderDeliveryDate
        record={{ ...record, actual_delivery_at: "2026-12-09T16:00:00Z" }}
      />
    </CoreAdminContext>,
  );
  await expect
    .element(screen2.getByRole("button", { name: "交期 OD-LATE" }).last())
    .toHaveTextContent(/已送.*12-10.*晚 2 天/);
});
