import { createClient } from "npm:@supabase/supabase-js@2.99.1";
import { readPhoto } from "../_shared/documentImage.ts";
const url = Deno.env.get("SUPABASE_URL")!;
const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const catalogHost = new Map([
  [
    "https://ciwaibtotispazfviims.supabase.co",
    "https://crm-preview.romiku.com",
  ],
  ["https://vddjodsbmuarshnytyvb.supabase.co", "https://crm2.romiku.com"],
]).get(url);
type Job = { key: string; sku: string; source_url: string; attempts: number };
async function lookup(jobs: Job[]) {
  const skus = [
    ...new Set(
      jobs
        .map((j) => j.sku)
        .filter((s) => s && s.length <= 100 && !s.includes(",")),
    ),
  ];
  if (!catalogHost || !skus.length) return {};
  const r = await fetch(
    catalogHost +
      "/api/product-images?" +
      new URLSearchParams({ skus: skus.join(",") }),
    { signal: AbortSignal.timeout(9000), redirect: "error" },
  );
  if (!r.ok) throw Error("catalog");
  return (await r.json()).images as Record<string, string>;
}
async function savePhoto(blob: Blob) {
  const hash = Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()),
    ),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
  const path = hash + "." + blob.type.slice(6);
  const { error } = await db.storage
    .from("romiku-document-images")
    .upload(path, blob, { contentType: blob.type, upsert: false });
  if (error && !/duplicate|already exists/i.test(error.message)) throw error;
  return path;
}
Deno.serve(async (req) => {
  const token = req.headers.get("x-archive-token");
  if (req.method !== "POST" || !token || token.length !== 64)
    return new Response(null, { status: 403 });
  const { data, error } = await db.rpc("romiku_claim_images", {
    p_token: token,
  });
  if (error)
    return new Response(null, { status: error.code === "42501" ? 403 : 500 });
  const jobs: Job[] = data;
  let catalog: Promise<Record<string, string>> | undefined;
  let saved = 0;
  const queue = [...jobs];
  async function processQueue() {
    while (queue.length) {
      const job = queue.shift()!;
      let issue = "transport";
      try {
        let photo = await readPhoto(job.source_url);
        const recovered = !photo;
        if (!photo) {
          const images = await (catalog ??= lookup(jobs));
          const exact = Object.hasOwn(images, job.sku) ? images[job.sku] : null;
          if (exact && exact !== job.source_url) photo = await readPhoto(exact);
          if (!exact && !job.source_url) issue = "no_match";
        }
        if (photo) {
          const path = await savePhoto(photo);
          const { error } = await db
            .from("romiku_document_images")
            .update({
              object_path: path,
              recovered,
              saved_at: new Date().toISOString(),
              last_issue: null,
            })
            .eq("key", job.key)
            .is("object_path", null);
          if (error) throw error;
          saved++;
          continue;
        }
      } catch {
        issue = "retry";
      }
      const minutes =
        issue === "no_match"
          ? 1440
          : Math.min(1440, 2 ** Math.min(11, job.attempts));
      await db
        .from("romiku_document_images")
        .update({
          last_issue: issue,
          next_try: new Date(Date.now() + minutes * 60000).toISOString(),
        })
        .eq("key", job.key)
        .is("object_path", null);
    }
  }
  await Promise.all(Array.from({ length: 4 }, processQueue));
  return Response.json({ processed: jobs.length, saved });
});
