/// <reference types="vite/client" />

export type ImageLine = { archiveId?: string; sku: string; imageUrl: string };
export const archiveId = (value: unknown) =>
  typeof value === "string" &&
  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
    ? value
    : undefined;
const bucket = "romiku-document-images";
type ArchiveRecord = {
  item_id: string;
  sku: string;
  source_url: string;
  object_path: string | null;
};
export function matchArchivedPath(line: ImageLine, rows: ArchiveRecord[]) {
  const matches = rows.filter(
    (r) =>
      r.item_id === line.archiveId &&
      r.sku === line.sku &&
      r.source_url === line.imageUrl,
  );
  return matches.length === 1 ? matches[0].object_path : null;
}
// Sign a batch under the caller's RLS permissions. Never write temporary URLs into a document.
async function resolveBatch(lines: ImageLine[]) {
  const { getSupabaseClient } = await import(
    "../../atomic-crm/providers/supabase/supabase.js"
  );
  const db = getSupabaseClient();
  const { data, error } = await db
    .from("romiku_document_images")
    .select("item_id,sku,source_url,object_path")
    .in(
      "item_id",
      lines.map((l) => l.archiveId!),
    )
    .abortSignal(AbortSignal.timeout(7000));
  if (error || !data) return [];
  const paths = lines.map((l) => matchArchivedPath(l, data));
  const unique = [...new Set(paths.filter((p): p is string => !!p))];
  if (!unique.length) return [];
  const { data: signed } = await db.storage
    .from(bucket)
    .createSignedUrls(unique, 1800);
  const urls = new Map(signed?.map((s) => [s.path, s.signedUrl]));
  return paths.map((p) => (p ? urls.get(p) : undefined));
}
type Entry = { line: ImageLine; done: (url?: string) => void };
let waiting: Entry[] = [];
function flush() {
  const all = waiting;
  waiting = [];
  for (let i = 0; i < all.length; i += 50) {
    const batch = all.slice(i, i + 50);
    const timeout = setTimeout(() => batch.forEach((e) => e.done()), 10000);
    resolveBatch(batch.map((e) => e.line))
      .catch(() => [])
      .then((urls) => {
        clearTimeout(timeout);
        batch.forEach((e, j) => e.done(urls[j]));
      });
  }
}
export function archiveUrl(line: ImageLine): Promise<string | undefined> {
  if (
    !archiveId(line.archiveId) ||
    !import.meta.env?.VITE_SUPABASE_URL ||
    import.meta.env.VITE_IS_DEMO === "true"
  )
    return Promise.resolve(undefined);
  return new Promise((done) => {
    waiting.push({ line, done });
    if (waiting.length === 1) queueMicrotask(flush);
  });
}
