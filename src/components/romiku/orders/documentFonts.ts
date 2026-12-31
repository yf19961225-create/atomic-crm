// Cache only the static fonts, never workbooks, images or customer data.
const fonts = new Map<string, Promise<ArrayBuffer>>();

async function load(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("PDF 字体加载失败，请重试。");
  const bytes = await response.arrayBuffer();
  if (!bytes.byteLength) throw new Error("PDF 字体下载中断，请重试。");
  return bytes;
}

export function documentFont(url: string) {
  const cached = fonts.get(url);
  if (cached) return cached;
  const pending = load(url)
    .catch(() => load(url))
    .catch(() => {
      fonts.delete(url);
      throw new Error("PDF 字体加载失败，请检查网络后重试。");
    });
  fonts.set(url, pending);
  return pending;
}
