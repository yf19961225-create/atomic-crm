// Local preview build only. Exercise an actual service worker and a new window
// with the same installed-app storage, without using any production account.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";

const dir = resolve(process.argv[2] || "dist");
const types = {
  ".js": "text/javascript",
  ".html": "text/html",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
};
test(
  "installed preview starts with a slow network and no second password submission",
  { timeout: 35000 },
  async (t) => {
    let slow = false,
      submitted = 0;
    const server = createServer(async (req, res) => {
      const path = new URL(req.url, "http://localhost").pathname;
      const file = resolve(dir, path === "/" ? "index.html" : path.slice(1));
      if (!file.startsWith(dir + sep)) return res.writeHead(404).end();
      if (slow && path === "/") await new Promise((r) => setTimeout(r, 5000));
      try {
        const data = await readFile(file);
        res.writeHead(200, {
          "Content-Type": types[extname(file)] || "application/octet-stream",
          "Cache-Control": "no-cache",
        });
        res.end(data);
      } catch {
        res.writeHead(404).end();
      }
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const origin = "http://127.0.0.1:" + server.address().port;
    const browser = await chromium.launch();
    t.after(async () => {
      await browser.close();
      server.close();
      server.closeAllConnections();
    });
    const ctx = await browser.newContext({
      isMobile: true,
      viewport: { width: 390, height: 844 },
      serviceWorkers: "allow",
    });
    await ctx.addInitScript(() =>
      Object.defineProperty(navigator, "standalone", { value: true }),
    );
    const user = {
      id: "local-user",
      email: "mobile@example.invalid",
      user_metadata: {},
      app_metadata: {},
    };
    await ctx.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (url.origin !== "https://ciwaibtotispazfviims.supabase.co")
        return route.abort();
      if (
        url.pathname === "/auth/v1/token" &&
        route.request().method() === "POST"
      )
        submitted++;
      const json =
        {
          "/auth/v1/token": {
            user,
            access_token: "test-only",
            refresh_token: "test-only",
            expires_in: 3600,
            token_type: "bearer",
          },
          "/auth/v1/user": user,
          "/rest/v1/init_state": [{ is_initialized: 1 }],
          "/rest/v1/sales": {
            id: 1,
            first_name: "测试",
            administrator: true,
            user_id: user.id,
            disabled: false,
          },
          "/rest/v1/rpc/romiku_phone_source": {
            uid: user.id,
            orders: [],
            items: [],
            prefs: {},
            states: {},
          },
        }[url.pathname] ?? [];
      return route.fulfill({ json });
    });
    const first = await ctx.newPage();
    const work = (page) =>
      page
        .getByRole("heading", { name: "工作台", exact: true })
        .waitFor({ timeout: 8000 });
    await first.goto(origin + "/?v=test", { waitUntil: "commit" });
    await first.fill("input[type=email]", user.email, { timeout: 6000 });
    await first.fill("input[type=password]", "test-only");
    await first.locator("form button").click({ timeout: 6000 });
    await work(first);
    await first.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await first.waitForFunction(() => navigator.serviceWorker.controller);
    const cachePaths = await first.evaluate(async () =>
      (
        await Promise.all(
          (await globalThis.caches.keys()).map(async (k) =>
            (await (await globalThis.caches.open(k)).keys()).map(
              (r) => new URL(r.url).pathname,
            ),
          ),
        )
      ).flat(),
    );
    assert.ok(cachePaths.includes("/"), "missing installed app launch URL");
    await first.close();
    slow = true;
    const second = await ctx.newPage();
    const t0 = Date.now();
    await second.goto(origin + "/", { waitUntil: "commit" });
    await work(second);
    t.diagnostic(`reopen ${Date.now() - t0} ms, submissions ${submitted}`);
    assert.equal(submitted, 1);
    assert.ok(
      Date.now() - t0 < 3500,
      "installed app waited for slow HTML instead of cached shell",
    );
    assert.ok(
      !cachePaths.some(
        (p) =>
          p === "/stats.html" ||
          p.includes("XlsxRenderer") ||
          p.startsWith("/assets/App-"),
      ),
    );
    assert.ok(
      cachePaths.every(
        (p) => !p.startsWith("/rest/") && !p.startsWith("/auth/"),
      ),
    );
  },
);
