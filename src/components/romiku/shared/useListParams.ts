import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router";

export type ListSort = { field: string; order: "ASC" | "DESC" };

/**
 * List state (page, filters, search, sort) kept in the URL so that a refresh,
 * the back button or a shared link restores the same view.
 */
export function useListParams(defaultSort: ListSort) {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get("page")) || 1);
  const status = params.get("status") || "";
  const search = params.get("q") || "";
  const archived = params.get("archived") === "1";
  const sortField = params.get("sort") || defaultSort.field;
  const sortOrder: ListSort["order"] =
    params.get("order") === "ASC"
      ? "ASC"
      : params.get("order") === "DESC"
        ? "DESC"
        : params.get("sort")
          ? "ASC"
          : defaultSort.order;
  const sort = useMemo(
    () => ({ field: sortField, order: sortOrder }),
    [sortField, sortOrder],
  );
  const update = useCallback(
    (patch: Record<string, string | number | boolean | null>) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(patch)) {
            const text =
              value === true ? "1" : value === false ? "" : String(value ?? "");
            if (!text || (key === "page" && text === "1")) next.delete(key);
            else next.set(key, text);
          }
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  return {
    page,
    status,
    search,
    archived,
    sort,
    /** Several changes at once (separate setters in one tick would race). */
    update,
    setPage: (next: number) => update({ page: next }),
    setStatus: (next: string) => update({ status: next, page: 1 }),
    setSearch: (next: string) => update({ q: next, page: 1 }),
    setArchived: (next: boolean) => update({ archived: next, page: 1 }),
    toggleSort: (field: string) =>
      update({
        sort: field,
        order: sort.field === field && sort.order === "ASC" ? "DESC" : "ASC",
        page: 1,
      }),
  };
}
