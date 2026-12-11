import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useDataProvider, type RaRecord } from "ra-core";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

const allSuppliers = {
  pagination: { page: 1, perPage: 500 },
  sort: { field: "name", order: "ASC" as const },
  filter: {},
};

/**
 * The supplier of one production order, saved on its own (not part of the
 * production workspace save). Suggestions come from the CRM's own
 * product-supplier records for this order's SKUs and are only offered, never
 * applied without a click. Nothing in the product library is changed.
 */
export function ProductionSupplierSelect({
  productionId,
  supplierId,
  skus = [],
  disabled = false,
}: {
  productionId: string;
  supplierId?: string | null;
  skus?: string[];
  disabled?: boolean;
}) {
  const provider = useDataProvider();
  const cache = useQueryClient();
  const [value, setValue] = useState(supplierId ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => setValue(supplierId ?? ""), [supplierId]);

  const suppliers = useQuery({
    queryKey: ["production-supplier-choices"],
    queryFn: () => provider.getList("romiku_suppliers", allSuppliers),
    staleTime: 60_000,
  });
  const uniqueSkus = [...new Set(skus.filter(Boolean))].sort();
  const linked = useQuery({
    queryKey: ["production-supplier-suggestions", uniqueSkus],
    queryFn: () =>
      provider.getList("romiku_product_suppliers", {
        ...allSuppliers,
        sort: { field: "sku", order: "ASC" },
        filter: {
          "sku@in": `(${uniqueSkus.map((sku) => `"${sku.replaceAll('"', '\\"')}"`).join(",")})`,
        },
      }),
    enabled: uniqueSkus.length > 0 && !supplierId,
    staleTime: 60_000,
  });

  const choices = (suppliers.data?.data ?? []).filter(
    (s) => (!s.archived_at && s.status !== "inactive") || s.id === value,
  );
  const suggestion = suggestedSupplierId(linked.data?.data ?? []);
  const suggested = choices.find((s) => s.id === suggestion);

  const save = async (next: string) => {
    if (next === value) return;
    const previous = value;
    const chosen = choices.find((s) => s.id === next);
    setValue(next);
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      await provider.update("romiku_production_orders", {
        id: productionId,
        data: {
          supplier_id: next || null,
          supplier_snapshot: chosen ? { name: chosen.name } : null,
        },
        previousData: { id: productionId, supplier_id: previous || null },
      });
      await cache.invalidateQueries();
      setMessage("供应商已保存。");
    } catch {
      setValue(previous);
      setFailed(true);
      setMessage("供应商保存失败，请刷新后重试。");
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <select
        aria-label="供应商"
        className="h-8 rounded-md border bg-background px-2 text-sm"
        value={value}
        disabled={disabled || busy || suppliers.isPending}
        onChange={(event) => void save(event.target.value)}
      >
        <option value="">未指定供应商</option>
        {choices.map((s) => (
          <option key={String(s.id)} value={String(s.id)}>
            {s.name}
          </option>
        ))}
      </select>
      {!value && suggested && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled || busy}
          onClick={() => void save(String(suggested.id))}
        >
          用产品库记录的：{suggested.name}
        </Button>
      )}
      {message && (
        <span
          role={failed ? "alert" : "status"}
          className={failed ? "text-destructive text-xs" : "text-xs"}
        >
          {message}
        </span>
      )}
    </span>
  );
}

/**
 * One supplier for the whole production order: the preferred supplier when
 * every linked SKU agrees on it, otherwise the only supplier on record.
 */
export function suggestedSupplierId(links: RaRecord[]) {
  const active = links.filter((l) => l.active !== false);
  const preferred = new Set(
    active.filter((l) => l.preferred).map((l) => String(l.supplier_id)),
  );
  if (preferred.size === 1) return [...preferred][0];
  const any = new Set(active.map((l) => String(l.supplier_id)));
  return any.size === 1 ? [...any][0] : undefined;
}
