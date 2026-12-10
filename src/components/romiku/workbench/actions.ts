import type { RaRecord } from "ra-core";
import type { SourceEvent } from "../calendar/aggregation";
import { balanceDue, creditDays } from "../orders/creditTerms";

/** Balance reminder date: the credit-term day once delivered, else the saved one. */
const balanceDueAt = (order: RaRecord) => {
  if (!creditDays(order)) return order.balance_due_at;
  const due = balanceDue(order);
  return due.kind === "date" && due.day ? `${due.day}T00:00:00+08:00` : null;
};

export const actionGroups = {
  website_new: "新网站询盘",
  website_pending: "待处理网站询盘／跟进",
  outbound: "外贸开发跟进",
  outbound_overdue: "逾期外贸开发跟进",
  quote: "待处理报价单",
  pi: "待处理形式发票",
  deposit: "待收定金",
  balance: "待收尾款",
  production: "生产／到期事项",
  packing: "装箱／发运",
  delivery: "订单交付",
  task: "手动任务",
};
export type ActionGroup = keyof typeof actionGroups;
export type Action = SourceEvent & {
  group: ActionGroup;
  urgent?: boolean;
  amount?: number;
  currency?: string;
};
export type ActionData = Record<string, RaRecord[]>;
export const actionResources = [
  "romiku_workbench",
  "romiku_website_inquiries",
  "romiku_quotes",
  "romiku_pis",
  "romiku_order_totals",
  "romiku_production_orders",
  "romiku_packing_lists",
  "romiku_manual_tasks",
];
export const isOverdue = (event: SourceEvent, now: Date) =>
  !!event.due_at && Date.parse(event.due_at) < now.getTime();
export function buildActions(data: ActionData, now = new Date()): Action[] {
  const actions: Action[] = [];
  const add = (
    record: RaRecord,
    resource: string,
    group: ActionGroup,
    due?: string | null,
    extra: Partial<Action> = {},
  ) =>
    actions.push({
      id: `${group}:${record.id}`,
      source_id: String(record.id),
      source_table: resource,
      title: record.document_number || record.title || record.name,
      owner_id: record.owner_id,
      status: record.status || "pending",
      due_at: due,
      event_type: group,
      group,
      ...extra,
    });
  const active = (resource: string) =>
    (data[resource] || []).filter((r) => !r.archived_at);
  for (const r of active("romiku_website_inquiries")) {
    if (r.status === "pending_screening")
      add(r, "romiku_website_inquiries", "website_new", r.next_follow_up_at);
    if (
      [
        "pending_contact",
        "pending_quote",
        "quoted",
        "following_up",
        "customer_no_reply",
      ].includes(r.status)
    )
      add(
        r,
        "romiku_website_inquiries",
        "website_pending",
        r.next_follow_up_at,
      );
  }
  for (const raw of data.romiku_workbench || []) {
    const e = raw as SourceEvent;
    if (e.event_type === "outbound_follow_up")
      actions.push({
        ...e,
        group: isOverdue(e, now) ? "outbound_overdue" : "outbound",
      });
    if (
      e.event_type === "order_delivery" &&
      !["cancelled", "voided"].includes(e.status)
    )
      actions.push({ ...e, group: "delivery" });
    if (
      e.event_type === "production_anomaly" &&
      ["received", "cancelled"].includes(e.status)
    )
      actions.push({ ...e, group: "production", urgent: true });
  }
  for (const [resource, group] of [
    ["romiku_quotes", "quote"],
    ["romiku_pis", "pi"],
  ] as const) {
    for (const r of active(resource))
      if (
        [
          resource === "romiku_quotes" ? "pending_quote" : "draft",
          "sent",
        ].includes(r.status)
      ) {
        const dates = [r.follow_up_at, r.due_at].filter(Boolean).sort();
        add(r, resource, group, dates[0]);
      }
  }
  for (const r of active("romiku_order_totals")) {
    if (
      ["cancelled", "voided"].includes(r.status) ||
      Number(r.remaining_amount) <= 0
    )
      continue;
    const deposit = Math.min(
      Number(r.deposit_remaining),
      Number(r.remaining_amount),
    );
    if (deposit > 0)
      add(r, "romiku_orders", "deposit", r.deposit_due_at, {
        amount: deposit,
        currency: r.currency,
      });
    // Only the current unpaid stage is actionable; totals remain unchanged.
    else
      add(r, "romiku_orders", "balance", balanceDueAt(r), {
        amount: Number(r.remaining_amount),
        currency: r.currency,
      });
  }
  for (const r of active("romiku_production_orders"))
    if (!["received", "cancelled"].includes(r.status))
      add(r, "romiku_production_orders", "production", r.factory_due_at, {
        urgent: !!r.anomaly_flags?.length,
      });
  for (const r of active("romiku_packing_lists"))
    add(r, "romiku_packing_lists", "packing", r.packing_at);
  for (const r of active("romiku_manual_tasks"))
    if (!r.completed_at)
      add(r, "romiku_manual_tasks", "task", r.due_at, {
        urgent: ["urgent", "high"].includes(r.priority),
      });
  return actions.sort((a, b) => {
    const rank = (x: Action) =>
      isOverdue(x, now)
        ? 0
        : x.urgent
          ? 1
          : x.group === "website_new"
            ? 2
            : x.due_at
              ? 3
              : 4;
    return (
      rank(a) - rank(b) ||
      (a.due_at ? Date.parse(a.due_at) : Infinity) -
        (b.due_at ? Date.parse(b.due_at) : Infinity) ||
      String(a.id).localeCompare(String(b.id))
    );
  });
}
