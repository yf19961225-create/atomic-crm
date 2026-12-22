import { Building2 } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { SupplierOption } from "./productDrawerActions";

// Radix reserves the empty string for clearing a selection.
const unset = "__no_supplier__";

type Props = {
  label: string;
  placeholder: string;
  options: SupplierOption[];
  value: string;
  onChange: (id: string) => void;
  name?: string;
  linked?: ReadonlySet<string>;
};

export function SupplierPicker({
  label,
  placeholder,
  options,
  value,
  onChange,
  name,
  linked,
}: Props) {
  const selected = options.find((option) => option.id === value);
  return (
    <Select
      value={value || unset}
      onValueChange={(id) => onChange(id === unset ? "" : id)}
    >
      {name && <input type="hidden" name={name} value={value} />}
      <SelectTrigger
        aria-label={label}
        className="ds-supplier-trigger"
        data-empty={!value}
      >
        <Building2 aria-hidden size={17} />
        <SelectValue>{selected?.name ?? placeholder}</SelectValue>
      </SelectTrigger>
      <SelectContent
        className="ds-supplier-options"
        align="start"
        sideOffset={3}
      >
        {value && <SelectItem value={unset}>{placeholder}</SelectItem>}
        {options.map(({ id, name }) => (
          <SelectItem key={id} value={id} textValue={name}>
            <span className="truncate">{name}</span>
            {linked?.has(id) && <small aria-hidden="true">已关联</small>}
          </SelectItem>
        ))}
        {!options.length && (
          <p className="p-3 text-sm text-muted-foreground">暂无可选供应商</p>
        )}
      </SelectContent>
    </Select>
  );
}
