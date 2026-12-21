// Runs on the storefront host, outside the CMS worktree. Only use the commit
// behind production/current, never HEAD, a preview, or uncommitted product files.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { gzipSync } from "node:zlib";
import fs from "node:fs";
import path from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";

const languages = ["zh", "en", "es", "ptBR", "ar", "id", "fr"];
const localized = (obj) =>
  Object.fromEntries(
    languages.flatMap((lang) =>
      typeof obj?.[lang] === "string" && obj[lang] ? [[lang, obj[lang]]] : [],
    ),
  );
const positive = (value) =>
  Number.isSafeInteger(+value) && +value > 0 ? Number(value) : undefined;

export function buildCatalog({ products, groups, locales, legacy, release }) {
  const byCategory = new Map(groups.map((group) => [group.id, group]));
  const oldIds = new Map(legacy.map(({ sku, _id }) => [sku, _id]));
  assert(oldIds.size && oldIds.size === legacy.length);
  const skus = new Set(),
    ids = new Set(),
    pages = new Set();
  const categories = new Map();
  function category(id, depth = 0) {
    if (!id) return;
    assert(depth < 3 && byCategory.has(id), "Unexpected product category");
    if (!categories.has(id)) {
      const group = byCategory.get(id);
      categories.set(id, {
        _id: id,
        title: localized(group.title),
        slug: { current: id },
        parent: category(group.parent, depth + 1),
      });
    }
    return categories.get(id);
  }
  function image(key) {
    assert(/^[a-f0-9]{24}$/.test(key));
    const relative = "media/products/" + key + ".webp";
    assert(
      fs.existsSync(path.join(release, relative)),
      "Missing live product image " + key,
    );
    return { url: "https://www.romiku.com/" + relative };
  }
  // Project only fields displayed by the public catalog. No spread of raw CMS objects.
  const result = products
    .filter((p) => p.enabled !== false)
    .map((p) => {
      assert(/^[a-z0-9-]+$/.test(p.slug) && p.sku && p.images.length);
      const sku = p.sku;
      // Exact business SKU preserves CRM references even for renamed slugs and # suffixes.
      const _id =
        oldIds.get(sku) ?? "cms-" + Buffer.from(sku, "utf8").toString("hex");
      assert(
        !skus.has(sku) && !ids.has(_id) && !pages.has(p.slug),
        "Ambiguous product",
      );
      skus.add(sku);
      ids.add(_id);
      pages.add(p.slug);
      const leaf = category(p.cat);
      assert(leaf);
      const machine =
        (leaf.parent?.parent ?? leaf.parent ?? leaf)._id === "nail-machines";
      const unit = machine
        ? "machineUnit"
        : p.unit === "SET"
          ? "setUnit"
          : "pcs";
      const cartonQty = positive(p.qty);
      const moqQuantity = machine ? positive(cartonQty * 2) : positive(p.moq);
      const colors = p.variants.map((v) => ({
        name: localized(v.name),
        image: image(v.image),
      }));
      return {
        _id,
        sku,
        name: localized(p.name),
        category: leaf,
        images: p.images.map(image),
        colors,
        parameters: p.specs.map(([label, value]) => ({
          label: localized(label),
          value: localized(value),
        })),
        moqQuantity,
        moqUnit: Object.fromEntries(
          languages.map((lang) => [lang, locales[lang][unit]]),
        ),
        cartonQty,
        packaging: localized(p.pack),
        powerSupply: localized(p.supply),
        isPublished: true,
      };
    });
  assert(result.length > 0, "Empty catalog");
  const livePages = fs
    .readdirSync(path.join(release, "zh/product"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  assert.deepEqual(
    pages,
    new Set(livePages),
    "Committed catalog does not match live product pages",
  );
  return result;
}

const readJSON = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
export function sync(home, privateDir) {
  process.umask(0o077);
  const current = path.join(home, "sites/romiku-production/current");
  const target = fs.readlinkSync(current);
  const revision = /^releases\/(?:cms-)?[0-9-]+-([a-f0-9]{12})$/.exec(
    target,
  )?.[1];
  assert(revision, "Invalid public release pointer");
  const output = path.join(privateDir, "catalog.json.gz");
  const marker = path.join(privateDir, "version");
  if (
    fs.existsSync(output) &&
    fs.existsSync(marker) &&
    fs.readFileSync(marker, "utf8") === revision
  )
    return;
  const cwd = path.join(home, "sites/romiku-cms/app");
  const temp = fs.mkdtempSync(path.join(privateDir, "build-"));
  try {
    const archive = path.join(temp, "data.tar");
    execFileSync(
      "git",
      [
        "archive",
        "--format=tar",
        "--output",
        archive,
        revision,
        "content/groups.json",
        "content/locales",
        "content/products",
      ],
      { cwd },
    );
    execFileSync("tar", ["-xf", archive], { cwd: temp });
    const get = (name) => readJSON(path.join(temp, "content", name));
    const products = fs
      .readdirSync(path.join(temp, "content/products"))
      .filter((file) => file.endsWith(".json"))
      .sort()
      .map((file) => get("products/" + file));
    const result = buildCatalog({
      products,
      groups: get("groups.json"),
      locales: Object.fromEntries(
        languages.map((lang) => [lang, get("locales/" + lang + ".json")]),
      ),
      legacy: readJSON(path.join(privateDir, "legacy-ids.json")),
      release: path.resolve(path.dirname(current), target),
    });
    const encoded = gzipSync(
      JSON.stringify({ version: 1, revision, count: result.length, result }),
    );
    fs.writeFileSync(path.join(temp, "snapshot"), encoded);
    fs.writeFileSync(path.join(temp, "version"), revision);
    assert.equal(
      fs.readlinkSync(current),
      target,
      "Release changed mid-export",
    );
    fs.renameSync(path.join(temp, "snapshot"), output);
    fs.renameSync(path.join(temp, "version"), marker);
    process.stdout.write(
      [new Date().toISOString(), revision, result.length, encoded.length].join(
        " ",
      ) + "\n",
    );
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  sync(homedir(), import.meta.dirname);
