import { expect, it, vi, afterEach } from "vitest";
import { documentFont } from "./documentFonts";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("retries a dropped font download once and shares it across exports", async () => {
  const request = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(new Response("font"));
  vi.stubGlobal("fetch", request);
  const [a, b] = await Promise.all([
    documentFont("test-one"),
    documentFont("test-one"),
  ]);
  expect(a).toBe(b);
  expect(await documentFont("test-one")).toBe(a);
  expect(request).toHaveBeenCalledTimes(2);
});

it("allows a later export to fetch again after both attempts fail", async () => {
  const request = vi
    .fn()
    .mockResolvedValue(new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", request);
  await expect(documentFont("test-two")).rejects.toThrow("PDF 字体加载失败");
  expect(request).toHaveBeenCalledTimes(2);
  request.mockResolvedValue(new Response("font"));
  expect((await documentFont("test-two")).byteLength).toBe(4);
});
