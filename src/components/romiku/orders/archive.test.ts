import { expect, it, vi, afterEach } from "vitest";
import * as render from "./orderXlsxRenderer";
import * as worker from "../../../../supabase/functions/_shared/documentImage";
afterEach(() => vi.restoreAllMocks());
const row = {
  sku: "ST210",
  imageUrl: "https://romiku.com/images/products-local/st210.jpg",
};
it("reports every failed saved picture by row and exact SKU before exporting", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(
    async () => new Response("", { status: 404 }),
  );
  expect(render).toHaveProperty("preflightDocumentImages");
  await expect(
    render.preflightDocumentImages([row, { ...row, sku: "ST21" }], 10),
  ).rejects.toThrow(/第 1 行.*ST210.*第 2 行.*ST21/s);
});
it("keeps manual no-photo lines optional after an explicit warning", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(
    async () => new Response("", { status: 404 }),
  );
  const confirm = vi
    .spyOn(window, "confirm")
    .mockReturnValueOnce(false)
    .mockReturnValueOnce(true);
  expect(render).toHaveProperty("preflightDocumentImages");
  const lines = [{ sku: "MANUAL", imageUrl: "" }];
  await expect(
    render.preflightDocumentImages(lines, 9, window.confirm),
  ).rejects.toThrow(/取消/);
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining("MANUAL"));
  expect(
    await render.preflightDocumentImages(lines, 9, window.confirm),
  ).toEqual([undefined]);
});
it("rejects a corrupt response even if marked as an image", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(
    async () =>
      new Response("broken", { headers: { "Content-Type": "image/jpeg" } }),
  );
  expect(await render.prepareProductImage(row.imageUrl, 10)).toBeUndefined();
});
it("archive worker only follows approved product sources and exact keys", () => {
  expect(worker).toHaveProperty("approvedArchiveSource");
  expect(worker.approvedArchiveSource(row.imageUrl)).toBeTruthy();
  for (const bad of [
    "https://www.romiku.com.evil.com/media/products/a.webp",
    "https://romiku.com/api/private",
    "http://romiku.com/images/products-local/local.jpg",
    "https://res.cloudinary.com/other/image/upload/a.png",
  ])
    expect(worker.approvedArchiveSource(bad)).toBeFalsy();
});
import { matchArchivedPath } from "../products/documentArchive";
it("does not reuse a backup after a line, SKU, or source changes", () => {
  const saved = { ...row, archiveId: "a" };
  const record = {
    item_id: "a",
    sku: row.sku,
    source_url: row.imageUrl,
    object_path: "stored.jpg",
  };
  expect(matchArchivedPath(saved, [record])).toBe("stored.jpg");
  for (const patch of [
    { sku: "ST21" },
    { archiveId: "b" },
    { imageUrl: "changed" },
  ]) {
    expect(matchArchivedPath({ ...saved, ...patch }, [record])).toBeNull();
  }
  expect(matchArchivedPath(saved, [record, record])).toBeNull();
});
it("rejects HTML masquerading as an image and disallows redirects", async () => {
  const remote = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response("<html>the requested file no longer exists</html>", {
      headers: { "content-type": "image/jpeg" },
    }),
  );
  expect(await worker.readPhoto(row.imageUrl)).toBeNull();
  expect(remote.mock.calls[0][1]).toMatchObject({
    redirect: "error",
    credentials: "omit",
  });
});
