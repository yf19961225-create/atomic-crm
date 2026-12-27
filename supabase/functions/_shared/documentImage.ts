// No arbitrary redirects, query strings, credentials, or non-product paths.
export function approvedArchiveSource(value: string) {
  try {
    const u = new URL(value);
    if (
      u.protocol !== "https:" ||
      u.search ||
      u.hash ||
      u.username ||
      u.password ||
      u.port
    )
      return false;
    if (u.hostname === "res.cloudinary.com")
      return u.pathname.startsWith("/dujtss32z/image/upload/");
    return (
      ["www.romiku.com", "romiku.com"].includes(u.hostname) &&
      /^\/(images\/products-local|media\/products)\/[^/]+\.(webp|png|jpe?g)$/i.test(
        u.pathname,
      )
    );
  } catch {
    return false;
  }
}
export async function readPhoto(url: string): Promise<Blob | null> {
  if (!approvedArchiveSource(url)) return null;
  const target = new URL(url);
  if (target.hostname === "romiku.com") target.hostname = "www.romiku.com";
  const limit = 8388608;
  try {
    const r = await fetch(target, {
      signal: AbortSignal.timeout(7000),
      redirect: "error",
      credentials: "omit",
    });
    if (!r.ok || !r.body || Number(r.headers.get("content-length")) > limit) {
      await r.body?.cancel();
      return null;
    }
    const reader = r.body.getReader();
    let size = 0;
    const parts: ArrayBuffer[] = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        return null;
      }
      parts.push(value.slice().buffer);
    }
    const blob = new Blob(parts);
    if (blob.size < 32) return null;
    const bytes = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
    const text = String.fromCharCode(...bytes);
    const type = text.startsWith("\x89PNG\r\n\x1a\n")
      ? "image/png"
      : text.startsWith("\xff\xd8\xff")
        ? "image/jpeg"
        : text.startsWith("RIFF") && text.endsWith("WEBP")
          ? "image/webp"
          : "";
    return type ? blob.slice(0, blob.size, type) : null;
  } catch {
    return null;
  }
}
