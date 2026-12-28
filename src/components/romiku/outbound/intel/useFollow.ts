import { useDataProvider } from "ra-core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { directory, followSelected, type Choice } from "./follow";

export function useFollow() {
  const provider = useDataProvider();
  const cache = useQueryClient();
  const records = useQuery({
    queryKey: ["preview-follow-directory"],
    queryFn: () => directory(provider),
    retry: false,
  });
  const [failure, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  async function add(items: Choice[]) {
    if (lock.current || !records.data || records.error || !items.length)
      return false;
    lock.current = true;
    setBusy(true);
    fail("");
    try {
      await followSelected(provider, items);
      return true;
    } catch (e) {
      fail(e instanceof Error ? e.message : "保存失败，请重试。");
      return false;
    } finally {
      await cache.invalidateQueries({
        predicate: (q) =>
          [
            "preview-follow-directory",
            "romiku_outbound_companies",
            "outbound-board",
            "romiku-search",
            "romiku_outbound_summary",
          ].includes(String(q.queryKey[0])),
      });
      lock.current = false;
      setBusy(false);
    }
  }
  return {
    db: records.data,
    add,
    busy,
    disabled: busy || !records.data || !!records.error,
    failure,
    clear: () => fail(""),
    reload: () => void records.refetch(),
    error: records.isError,
  };
}
