import { useCallback } from "react";
import { useDataProvider, type DataProvider } from "ra-core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { readDocumentSnapshot } from "./atomicDocumentSave";

/**
 * How long a hover prefetch is skipped after a read. The detail page still
 * re-reads on open, and editing waits for that fresh read.
 */
export const DOCUMENT_FRESH_MS = 10_000;

type SnapshotKind = "quote" | "pi" | "order";

/** The query that loads a document's header and line items in one read. */
export const documentSnapshotQuery = (
  provider: DataProvider,
  kind: SnapshotKind,
  id: string,
) => ({
  queryKey: ["document-snapshot", kind, id],
  queryFn: () => readDocumentSnapshot(provider, kind, id),
});

/**
 * Starts loading the line items together with the header, instead of only
 * after the header has arrived. The editor reads the same cached query.
 */
export function useParallelDocumentSnapshot(kind: SnapshotKind, id: string) {
  const provider = useDataProvider();
  return useQuery({
    ...documentSnapshotQuery(provider, kind, id),
    enabled: !!id,
  });
}

/**
 * Returns a handler that starts loading a document while the pointer rests on
 * its link, so the detail page can show it at once while it re-reads.
 */
export function useDocumentPrefetch(kind: SnapshotKind, resource: string) {
  const provider = useDataProvider();
  const cache = useQueryClient();
  return useCallback(
    (id: unknown) => {
      const key = String(id ?? "");
      if (!key) return;
      void cache.prefetchQuery({
        queryKey: [resource, "getOne", { id: key }],
        queryFn: () =>
          provider.getOne(resource, { id: key }).then(({ data }) => data),
        staleTime: DOCUMENT_FRESH_MS,
      });
      void cache.prefetchQuery({
        ...documentSnapshotQuery(provider, kind, key),
        staleTime: DOCUMENT_FRESH_MS,
      });
    },
    [cache, provider, kind, resource],
  );
}
