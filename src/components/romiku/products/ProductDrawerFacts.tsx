import type { ReactNode } from "react";
import type { DrawerCost, DrawerSupplier } from "./productDrawerActions";

type Packing = Record<
  "qty_per_carton" | "length_cm" | "width_cm" | "height_cm",
  string
>;

const costSources: Record<string, string> = {
  manual: "手动",
  quote: "供应商报价",
  invoice: "采购发票",
};
export const costSourceLabel = (value: string) => costSources[value] ?? value;

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border px-3 py-1.5 text-xs text-muted-foreground">
      {label}
      <div className="text-sm font-semibold tabular-nums text-foreground">
        {children}
      </div>
    </div>
  );
}

/** Key numbers at the top of the product drawer (display only). */
export function ProductDrawerFacts({
  suppliers,
  costs,
  packing,
}: {
  suppliers: DrawerSupplier[];
  costs: DrawerCost[];
  packing: Packing;
}) {
  const active = suppliers.filter((s) => s.active !== false);
  const preferred = active.find((s) => s.preferred) ?? active[0];
  const latest = [...costs].sort((a, b) =>
    b.effective_date.localeCompare(a.effective_date),
  )[0];
  const volume =
    (Number(packing.length_cm) *
      Number(packing.width_cm) *
      Number(packing.height_cm)) /
    1_000_000;
  return (
    <div aria-label="产品关键数字" className="flex flex-wrap gap-2 px-4">
      <Fact label="首选供应商">
        {preferred?.supplier_name ?? (active.length ? "未设首选" : "—")}
        {active.length > 1 && (
          <span className="font-normal text-muted-foreground">
            {" "}
            +{active.length - 1}
          </span>
        )}
      </Fact>
      <Fact label="起订 / 交期">
        {preferred
          ? `${preferred.moq ?? "—"} · ${preferred.lead_days != null ? `${preferred.lead_days} 天` : "—"}`
          : "—"}
      </Fact>
      <Fact label="最近成本">
        {latest ? `${latest.currency} ${latest.cost}` : "—"}
      </Fact>
      <Fact label="每箱 / CBM">
        {packing.qty_per_carton || "—"} ·{" "}
        {volume > 0 ? `${volume.toFixed(3)} m³` : "缺箱规"}
      </Fact>
    </div>
  );
}
