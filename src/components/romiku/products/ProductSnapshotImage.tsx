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
function batchedWebsiteImage(sku: string) {
  return new Promise<string | undefined>((resolve, reject) => {
    pendingSkus.set(sku, [
      ...(pendingSkus.get(sku) ?? []),
      { resolve, reject },
    ]);
    if (!flushQueued) {
      flushQueued = true;
      // Rows mounted in the same render ask before this microtask runs.
      queueMicrotask(flushWebsiteBatch);
    }
  });
}

type Props = { sku?: string | null; imageUrl: unknown; sizeClassName?: string };

// Recovery is display-only. Never persist replacements into historical snapshots.
async function exactCandidates(sku: string, signal: AbortSignal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort, { once: true });
  if (signal.aborted) abort();
  const timeout = setTimeout(abort, 8_000);
  try {
    const [catalog, websiteUrl] = await Promise.all([
      // Unpublished products still belong to the CRM's own library.
      createSanityCatalogSource()
        .getPage({ search: sku, includeUnpublished: true }, controller.signal)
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

function SnapshotImage({ sku, imageUrl, sizeClassName = "h-9 w-9" }: Props) {
  const primary = sanityProductImageUrls([
    { url: typeof imageUrl === "string" ? imageUrl : undefined },
  ])[0];
  const [needsRecovery, setNeedsRecovery] = useState(!primary);
  const exhausted = useCallback(() => setNeedsRecovery(true), []);
  const recovery = useQuery({
    queryKey: ["product-image-recovery", sku],
    enabled: !!sku && needsRecovery,
    retry: false,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: true,
    queryFn: ({ signal }) => exactCandidates(sku!, signal),
  });
  return (
    <ProductCandidateImage
      sku={sku ?? ""}
      candidates={sanityProductImageUrls([
        { url: primary },
        ...(recovery.data?.candidates ?? []).map((url) => ({ url })),
      ])}
      websiteUrl={recovery.data?.websiteUrl}
      alt={`${sku || "产品"} 图片`}
      sizeClassName={sizeClassName}
      pending={recovery.isFetching}
      onExhausted={exhausted}
    />
  );
}

export function ProductSnapshotImage(props: Props) {
  return (
    <SnapshotImage
      key={`${props.sku ?? ""}\u0000${String(props.imageUrl ?? "")}`}
      {...props}
    />
  );
}
