import {
  ArrowLeftRight,
  Building2,
  Ellipsis,
  Link2Off,
  Pencil,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { DrawerSupplier } from "./productDrawerActions";

type Props = {
  supplier: DrawerSupplier;
  onEdit: () => void;
  onReplace: () => void;
  onRemove: () => void;
};

export function SupplierRelationRow({
  supplier,
  onEdit,
  onReplace,
  onRemove,
}: Props) {
  const name = supplier.supplier_name ?? supplier.supplier_id;
  const { length_cm, width_cm, height_cm, carton_weight_kg, qty_per_carton } =
    supplier;
  const dimensions =
    length_cm != null && width_cm != null && height_cm != null
      ? `${length_cm} × ${width_cm} × ${height_cm} cm`
      : null;
  return (
    <li className="ds-supplier-row">
      <div className="flex items-center gap-2">
        <span className="ds-company-icon">
          <Building2 size={17} aria-hidden />
        </span>
        <strong className="min-w-0 flex-1 break-words">{name}</strong>
        {supplier.preferred && (
          <span className="ds-tag" data-tone="ok">
            首选
          </span>
        )}
        <Button
          type="button"
          variant="ghost"
          aria-label="编辑采购信息"
          onClick={onEdit}
        >
          <Pencil aria-hidden />
          编辑
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              title="更多操作"
              aria-label={`更多操作 · ${name}`}
            >
              <Ellipsis aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onReplace}>
              <ArrowLeftRight aria-hidden />
              更换供应商
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={onRemove}>
              <Link2Off aria-hidden />
              删除关联
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <dl>
        <div>
          <dt>供应商货号</dt>
          <dd>{supplier.supplier_item_number || "—"}</dd>
        </div>
        <div>
          <dt>起订量</dt>
          <dd>{supplier.moq ?? "—"}</dd>
        </div>
        <div>
          <dt>交期</dt>
          <dd>
            {supplier.lead_days != null ? `${supplier.lead_days} 天` : "—"}
          </dd>
        </div>
      </dl>
      {(qty_per_carton != null || dimensions || carton_weight_kg != null) && (
        <p>
          供应商箱规{" "}
          {[
            qty_per_carton != null && `每箱 ${qty_per_carton} 件`,
            dimensions,
            carton_weight_kg != null && `${carton_weight_kg} kg`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
    </li>
  );
}
