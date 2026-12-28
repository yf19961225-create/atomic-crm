import { expect, test, vi } from "vitest";
import type { DataProvider, RaRecord } from "ra-core";
import {
  directory,
  followSelected,
  customsChoice,
  lookup,
  snapshot,
  type Choice,
} from "./follow";
import { workflowResources } from "../workflow";
import { example, task, prospects } from "../wyd/demo";
import { canArchive } from "../../customers/orderEligibility";

const preview =
  import.meta.env.VITE_DEPLOYMENT_ENV === "production" ||
  import.meta.env.VITE_DEPLOYMENT_ENV === "preview";
const first: Choice = {
  origin: "AI 自主开发",
  product: example.product,
  lead: prospects(task(example, 0))[0],
};
function setup() {
  const leads: RaRecord[] = [],
    customers: RaRecord[] = [];
  const create = vi.fn(
    async (resource: string, { data }: { data: RaRecord }) => {
      if (resource !== workflowResources.outbound)
        throw Error("unexpected resource");
      if (leads.some((x) => x.id === data.id)) throw Error("duplicate");
      leads.push(data);
      return { data };
    },
  );
  const provider = {
    getList: async (name: string) => ({
      data: [...(name === workflowResources.customer ? customers : leads)],
    }),
    create,
  } as unknown as DataProvider;
  return { leads, customers, create, provider };
}
test("eligibility requires an existing confirmed or later sales order", () => {
  for (const status of ["draft", "cancelled", "voided", "sent", undefined])
    expect(canArchive({ id: "one", status })).toBe(false);
  for (const status of [
    "confirmed",
    "ready_to_ship",
    "shipped",
    "in_production",
    "awaiting_payment",
    "completed",
  ])
    expect(canArchive({ id: "one", status })).toBe(true);
  expect(canArchive({ status: "confirmed" })).toBe(false);
  expect(
    canArchive({ id: "one", status: "confirmed", voided_at: "today" }),
  ).toBe(false);
});
test.skipIf(preview)(
  "follow is disabled outside configured deployments before any reads or writes",
  async () => {
    const { provider, create } = setup();
    await expect(followSelected(provider, [first])).rejects.toThrow("未启用");
    expect(create).not.toHaveBeenCalled();
  },
);
test.runIf(preview)(
  "only chosen leads are saved, cross-source repeats retain editing and follow-up data",
  async () => {
    const { provider, leads, customers } = setup();
    await followSelected(provider, []);
    expect(leads).toHaveLength(0);
    await followSelected(provider, [first, customsChoice(0), customsChoice(3)]);
    expect(leads).toHaveLength(2);
    expect(leads[0]).toMatchObject({
      name: first.lead.name,
      status: "to_develop",
      country: "墨西哥",
      grade: "A",
    });
    expect(snapshot(leads[0])?.product).toBe(example.product);
    leads[0].status = "contacted";
    leads[0].name = "Updated";
    await followSelected(provider, [customsChoice(0)]);
    expect(lookup(first.lead, await directory(provider)).id).toBe(leads[0].id);
    expect(leads).toHaveLength(2);
    expect(leads[0].status).toBe("contacted");
    expect(customers).toEqual([]);
  },
);
test.runIf(preview)(
  "duplicate manual customers, archived records, mock orders and pending duplicates are not imported",
  async () => {
    const { provider, leads, customers, create } = setup();
    for (const rows of [leads, customers]) {
      rows.push({ id: "manual", name: "  LUMA NAIL SUPPLY  " });
      await expect(followSelected(provider, [first])).rejects.toThrow("同");
      rows.pop();
    }
    await expect(followSelected(provider, [customsChoice(6)])).rejects.toThrow(
      "正式客户",
    );
    await expect(
      followSelected(provider, [
        { ...first, lead: { ...first.lead, duplicate: "待核对" } },
      ]),
    ).rejects.toThrow("待核对");
    expect(create).not.toHaveBeenCalled();
    await followSelected(provider, [first]);
    leads[0].archived_at = "today";
    await expect(followSelected(provider, [first])).rejects.toThrow("归档");
  },
);
test.runIf(preview)(
  "concurrent confirmations use one key and a failed batch can be retried",
  async () => {
    const { provider, leads, create } = setup();
    await Promise.all([
      followSelected(provider, [first]),
      followSelected(provider, [customsChoice(0)]),
    ]);
    expect(leads).toHaveLength(1);
    create.mockRejectedValueOnce(Error("timeout"));
    const batch = [first, customsChoice(3)];
    await expect(followSelected(provider, batch)).rejects.toThrow("未能保存");
    await followSelected(provider, batch);
    expect(leads).toHaveLength(2);
  },
);

test.runIf(preview)(
  "only explicit confirmation creates a lead, with one identity across both sources",
  async () => {
    const { indexCompany, choice } = await import("./archive");
    const { provider, create, leads, customers } = setup();
    const line = {
      date: "2026-10-12",
      key: "118:26:1:1",
      origin: "CN",
      description: "test item",
      file: "week.zip",
      row: 1,
    };
    const b = indexCompany({
      id: "PE:20123456789",
      name: "Example",
      country: "秘鲁",
      city: "",
      tax: "RUC 20123456789",
      role: "进口商",
      grade: "",
      score: null,
      product: "",
      angle: "",
      website: "",
      history: [],
      lines: [
        line,
        { ...line, key: "118:26:1:2" },
        { ...line, origin: "ES", key: "118:26:2:1" },
      ],
    });
    expect(b.summary.count).toBe(2);
    expect(b.summary.china).toBe(1);
    const ai = choice(b, false),
      customs = choice(b, true);
    expect(lookup(ai.lead, await directory(provider))).toEqual({});
    expect(
      lookup(customs.lead, {
        leads: [{ id: "x", name: "Old", registration_number: "20123456789" }],
        customers,
      }).blocked,
    ).toContain("税号");
    expect(create).not.toHaveBeenCalled();
    await followSelected(provider, [ai]);
    await followSelected(provider, [customs]);
    expect(create).toHaveBeenCalledTimes(1);
    expect(leads[0].registration_number).toBe("RUC 20123456789");
    expect(snapshot(leads[0])?.person.archive).toEqual(b.summary);
    expect(JSON.stringify(leads)).not.toContain("test item");
    expect(customers).toHaveLength(0);
  },
);
