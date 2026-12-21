import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildCatalog } from "./export.mjs";
test("exact legacy IDs, published-only projection and stable new identities", (t) => {
  const release = fs.mkdtempSync(path.join(os.tmpdir(), "catalog-"));
  t.after(() => fs.rmSync(release, { force: true, recursive: true }));
  const photo = "a".repeat(24);
  fs.mkdirSync(path.join(release, "media/products"), { recursive: true });
  fs.writeFileSync(path.join(release, "media/products", photo + ".webp"), "");
  for (const slug of ["qbc11", "new-hash"])
    fs.mkdirSync(path.join(release, "zh/product", slug), { recursive: true });
  const machine = {
    sku: "QBC11",
    slug: "qbc11",
    cat: "lamps",
    name: { zh: "灯", internal: "private" },
    qty: "20",
    moq: 1,
    images: [photo],
    variants: [{ name: { zh: "粉色" }, image: photo }],
    specs: [],
    notes: "private",
  };
  const extra = {
    ...machine,
    sku: "NEW#",
    slug: "new-hash",
    cat: "tools",
    moq: null,
  };
  const input = {
    release,
    legacy: [{ sku: "QBC11", _id: "product-sunc11" }],
    groups: [
      { id: "lamps", parent: "nail-machines" },
      { id: "nail-machines" },
      { id: "tools" },
    ],
    locales: Object.fromEntries(
      ["zh", "en", "es", "ptBR", "ar", "id", "fr"].map((k) => [
        k,
        { pcs: "pcs", machineUnit: "units" },
      ]),
    ),
    products: [machine, extra, { sku: "F21", enabled: false }],
  };
  const first = buildCatalog(input);
  assert.equal(first.length, 2);
  assert.equal(first[0]._id, "product-sunc11");
  assert.equal(first[0].moqQuantity, 40);
  assert.equal(first[0].colors[0].name.zh, "粉色");
  assert.equal(first[1].moqQuantity, undefined);
  assert(!JSON.stringify(first).includes("private"));
  assert.equal(
    buildCatalog({ ...input, products: [{ ...extra, moq: 20 }, machine] })[0]
      ._id,
    first[1]._id,
  );
  assert.throws(() => buildCatalog({ ...input, products: [extra] }));
  assert.throws(() =>
    buildCatalog({ ...input, products: [machine, extra, extra] }),
  );
});
