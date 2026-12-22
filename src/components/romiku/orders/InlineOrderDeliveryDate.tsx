import { saveDocumentHeaderPatch } from "../commercial/atomicDocumentSave";
import { useState } from "react";
import { useDataProvider, type RaRecord } from "ra-core";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { RomikuDatePicker } from "../shared/RomikuDatePicker";
import {
  localBusinessDateTime,
  resolveBusinessDateTime,
} from "../shared/businessDate";
import { shanghaiDay, shanghaiToday, shortDay } from "../shared/displayFormat";
import { orderDeliveryState } from "./orderDelivery";

type DeliveryField = "expected_delivery_at" | "actual_delivery_at";

/** Keeps the stored time of day when only the date is changed. */
function deliveryWrite(day: string | null, previous: unknown) {
  if (!day) return null;
  const stored = String(previous || "");
  const time =
    localBusinessDateTime(stored, "Asia/Shanghai").slice(11) || "00:00";
  const options = resolveBusinessDateTime(day, time, stored, "Asia/Shanghai");
  if (options.length !== 1)
    throw new Error("日期或时间不唯一，请在订单详情确认后保存。");
  return options[0];
}

export function OrderDeliveryBadge({
  record,
  today = shanghaiToday(),
}: {
  record: RaRecord;
  today?: string;
}) {
  const state = orderDeliveryState(record, today);
  if (state.kind === "none")
    return <span className="text-muted-foreground">—</span>;
  if (state.kind === "delivered")
    return (
      <span className="inline-flex flex-wrap items-center gap-1.5">
        <span className="ds-tag" data-tone="ok">
          ✓ 已送{state.actual ? ` ${shortDay(state.actual, today)}` : ""}
        </span>
        {!state.actual ? (
          <span className="text-muted-foreground text-xs">未记日期</span>
        ) : state.lateDays > 0 ? (
          <span className="text-muted-foreground text-xs">
            晚 {state.lateDays} 天
          </span>
        ) : null}
      </span>
    );
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span
        className="ds-tag"
        data-tone={state.overdueDays > 0 ? "danger" : undefined}
      >
        预计 {shortDay(state.expected, today)}
      </span>
      {state.overdueDays > 0 && (
        <span className="text-destructive text-xs">
          逾期 {state.overdueDays} 天
        </span>
      )}
    </span>
  );
}

/**
 * Order delivery ("交期") in the list: a badge that opens a small editor for
 * the expected date and the actual delivery date. Same authenticated update
 * path as the order editor; never sends a full totals-view row.
 */
export function InlineOrderDeliveryDate({ record }: { record: RaRecord }) {
  const provider = useDataProvider();
  const cache = useQueryClient();
  const [open, setOpen] = useState(false);
  const [expected, setExpected] = useState(
    shanghaiDay(record.expected_delivery_at),
  );
  const [actual, setActual] = useState(shanghaiDay(record.actual_delivery_at));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const label = record.document_number || record.id;
  const reset = () => {
    setExpected(shanghaiDay(record.expected_delivery_at));
    setActual(shanghaiDay(record.actual_delivery_at));
    setError("");
  };
  async function save() {
    setBusy(true);
    setError("");
    try {
      const patch: Partial<Record<DeliveryField, string | null>> = {};
      const fields: [DeliveryField, string | null][] = [
        ["expected_delivery_at", expected],
        ["actual_delivery_at", actual],
      ];
      for (const [field, day] of fields)
        if (day !== shanghaiDay(record[field]))
          patch[field] = deliveryWrite(day, record[field]);
      if (Object.keys(patch).length)
        await saveDocumentHeaderPatch(provider, "order", record, patch);
      setOpen(false);
      await cache.invalidateQueries();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "日期保存失败，请重试。",
      );
    } finally {
      setBusy(false);
    }
  }
  if (record.archived_at || record.status === "voided")
    return <OrderDeliveryBadge record={record} />;
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (next) reset();
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`交期 ${label}`}
          className="ds-delivery-trigger hover:bg-accent -mx-1 rounded-md px-1 py-0.5 text-left"
        >
          <OrderDeliveryBadge record={record} />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 space-y-3" align="start">
        <div className="space-y-1 text-xs text-muted-foreground">
          预计交期
          <RomikuDatePicker
            timeZone="Asia/Shanghai"
            label="预计交期"
            value={expected}
            onChange={setExpected}
            disabled={busy}
          />
        </div>
        <div className="space-y-1 text-xs text-muted-foreground">
          实际送货日期
          <RomikuDatePicker
            timeZone="Asia/Shanghai"
            label="实际送货日期"
            value={actual}
            onChange={setActual}
            disabled={busy}
          />
        </div>
        <p className="text-muted-foreground text-xs">
          状态改成“已送货”时会自动填上实际日期。
        </p>
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error} 输入已保留。
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => setOpen(false)}
          >
            取消
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => void save()}
          >
            {busy ? "保存中…" : "保存交期"}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
