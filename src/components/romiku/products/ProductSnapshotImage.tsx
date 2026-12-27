import { archiveId, archiveUrl } from "./documentArchive";
import { useCallback, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ProductCandidateImage } from "./ProductCandidateImage";
import { createSanityCatalogSource } from "./sanityCatalogSource";
import {
  loadWebsiteProductDetails,
  sanityProductImageUrls,
} from "./websiteProductImages";

/** Most SKUs the website image endpoint accepts in one request. */
const WEBSITE_BATCH_SIZE = 50;
let pendingSkus = new Map<
  string,
  Array<{ resolve: (url?: string) => void; reject: (e: unknown) => void }>
>();
let flushQueued = false;

function flushWebsiteBatch() {
  const batch = pendingSkus;
  pendingSkus = new Map();
  flushQueued = false;
  const skus = [...batch.keys()];
  for (let start = 0; start < skus.length; start += WEBSITE_BATCH_SIZE) {
    const chunk = skus.slice(start, start + WEBSITE_BATCH_SIZE);
    loadWebsiteProductDetails(
      chunk.map((sku) => ({ id: sku, sku, skuSort: sku, isPublished: true })),
    ).then(
      (website) =>
        chunk.forEach((sku) =>
          batch
            .get(sku)!
            .forEach(({ resolve }) => resolve(website.images.get(sku))),
        ),
      (error) =>
        chunk.forEach((sku) =>
          batch.get(sku)!.forEach(({ reject }) => reject(error)),
        ),
    );
  }
}

/**
 * One website image lookup for every row that asks in the same moment, so a
 * long document sends one request instead of one per row.
 */
function batchedWebsiteImage(sku: string, refresh = false) {
  return new Promise<string | undefined>((resolve, reject) => {
    pendingSkus.set(sku, [
      ...(pendingSkus.get(sku) ?? []),
      { resolve, reject },
    ]);
    if (!flushQueued) {
      flushQueued = true;
      // First renders share a microtask. Per-row poll timers run in separate
      // tasks, so only background refreshes need a short batching window.
      if (refresh) setTimeout(flushWebsiteBatch, 25);
      else queueMicrotask(flushWebsiteBatch);
    }
  });
}

type Props = {
  itemId?: unknown;
  sku?: string | null;
  imageUrl: unknown;
  sizeClassName?: string;
};

// Recovery is display-only. Never persist replacements into historical snapshots.
async function exactCandidates(sku: string, signal: AbortSignal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort, { once: true });
  if (signal.aborted) abort();
  const timeout = setTimeout(abort, 8_000);
  try {
    const [catalog, websiteUrl] = await Promise.all([
      createSanityCatalogSource()
        .getPage({ search: sku, includeUnpublished: false }, controller.signal)
        .catch(() => undefined),
      batchedWebsiteImage(sku).catch(() => undefined),
    ]);
    // Normalized search is only discovery. Identity must be exact and unambiguous.
    const matches =
      catalog?.products.filter((product) => product.sku === sku) ?? [];
    return {
      candidates: sanityProductImageUrls([
        ...(matches.length === 1 ? (matches[0].images ?? []) : []),
        { url: websiteUrl },
      ]),
      websiteUrl,
    };
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", abort);
  }
}

type ImageRecovery = Awaited<ReturnType<typeof exactCandidates>>;

function SnapshotImage({
  itemId,
  sku,
  imageUrl,
  sizeClassName = "h-9 w-9",
}: Props) {
  const primary = sanityProductImageUrls([
    { url: typeof imageUrl === "string" ? imageUrl : undefined },
  ])[0];
  const id = archiveId(itemId);
  const archive = useQuery({
    queryKey: ["document-image", id, sku, imageUrl],
    enabled: !!id,
    queryFn: async () =>
      (await archiveUrl({
        archiveId: id,
        sku: sku ?? "",
        imageUrl: typeof imageUrl === "string" ? imageUrl : "",
      })) ?? null,
    staleTime: (q) => (q.state.data ? 15 * 60 * 1000 : 60000),
    refetchInterval: (q) => (q.state.data ? 15 * 60 * 1000 : false),
    retry: false,
  });
  const [needsRecovery, setNeedsRecovery] = useState(!primary && !id);
  const exhausted = useCallback(() => setNeedsRecovery(true), []);
  const recovery = useQuery<ImageRecovery>({
    queryKey: ["product-image-recovery", sku],
    enabled:
      !!sku &&
      (needsRecovery || (!primary && !archive.data)) &&
      !archive.isLoading,
    retry: false,
    // A SKU may be published while this document is open. Only a hit is fresh.
    staleTime: (query) =>
      query.state.data?.candidates.length ? 5 * 60 * 1000 : 0,
    refetchOnWindowFocus: (query) => !query.state.data?.candidates.length,
    refetchOnMount: true,
    refetchInterval: (query) =>
      query.state.data?.candidates.length === 0 ? 30_000 : false,
    queryFn: async ({ signal, client, queryKey }) => {
      const previous = client.getQueryData<ImageRecovery>(queryKey);
      if (previous?.candidates.length !== 0)
        return exactCandidates(sku!, signal);

      // Both endpoints use the same published catalog. Recheck misses in a
      // single exact-SKU batch, without repeating a catalog search per row.
      const websiteUrl = await batchedWebsiteImage(sku!, true).catch(
        () => undefined,
      );
      return {
        candidates: sanityProductImageUrls([{ url: websiteUrl }]),
        websiteUrl,
      };
    },
  });
  return (
    <ProductCandidateImage
      sku={sku ?? ""}
      candidates={
        archive.isLoading
          ? []
          : sanityProductImageUrls([
              { url: archive.data ?? undefined },
              { url: primary },
              ...(recovery.data?.candidates ?? []).map((url) => ({ url })),
            ])
      }
      websiteUrl={recovery.data?.websiteUrl}
      alt={`${sku || "产品"} 图片`}
      sizeClassName={sizeClassName}
      pending={archive.isLoading || recovery.isLoading}
      onExhausted={archive.isLoading ? undefined : exhausted}
    />
  );
}

export function ProductSnapshotImage(props: Props) {
  return (
    <SnapshotImage
      key={`${String(props.itemId)}-${props.sku ?? ""}\u0000${String(props.imageUrl ?? "")}`}
      {...props}
    />
  );
}
