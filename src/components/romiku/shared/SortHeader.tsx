import { ChevronDown, ChevronUp, ChevronsUpDown } from "lucide-react";
import type { ListSort } from "./useListParams";

/** Clickable column title; the arrow shows the active sort direction. */
export function SortHeader({
  field,
  label,
  sort,
  onSort,
  disabled = false,
}: {
  field: string;
  label: string;
  sort: ListSort;
  onSort: (field: string) => void;
  disabled?: boolean;
}) {
  if (disabled) return <>{label}</>;
  const active = sort.field === field;
  const Icon = !active
    ? ChevronsUpDown
    : sort.order === "ASC"
      ? ChevronUp
      : ChevronDown;
  return (
    <button
      type="button"
      className="ds-sort-header"
      data-active={active ? "true" : "false"}
      aria-label={`按${label}排序`}
      onClick={() => onSort(field)}
    >
      {label}
      <Icon data-arrow aria-hidden size={14} />
    </button>
  );
}
