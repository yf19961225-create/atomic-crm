// Run against a preview build. Only local files and synthetic auth responses are used.
import { webkit, devices } from "playwright";
import { strict as assert } from "node:assert";
import { statSync } from "node:fs";
import { resolve, sep } from "node:path";

import { test, after, before } from "node:test";

const dir = resolve(process.argv[2] || "dist");
const origin = "https://crm-preview.romiku.com";
let browser;
before(async () => {
  browser = await webkit.launch();
});
after(async () => {
  await browser.close();
});
async function phone(t, blockScripts = false, blockAsset) {
  const page = await browser.newPage({
    ...devices["iPhone 14"],
    serviceWorkers: "block",
  });
  t.after(() => page.close());
  page.setDefaultTimeout(3500);
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) {
      if (blockScripts && url.pathname.endsWith(".js")) return route.abort();
      const file = resolve(
        dir,
        url.pathname === "/" ? "index.html" : url.pathname.slice(1),
      );
      if (!file.startsWith(dir + sep)) return route.abort();
      try {
        if (blockAsset?.(file)) return route.abort();
        return await route.fulfill({ path: file });
      } catch {
        return route.abort();
      }
    }
    if (url.hostname === "ciwaibtotispazfviims.supabase.co") {
      if (url.pathname === "/rest/v1/init_state") return; // simulate a stalled connection
      if (url.pathname === "/auth/v1/token")
        return route.fulfill({
          status: 400,
          json: {
            error: "invalid_grant",
            error_description: "Invalid login credentials",
          },
        });
    }
    return route.abort();
  });
  await page.goto(origin, { waitUntil: "commit" });
  return page;
}
test("mobile login appears and can retry even if JS fails", async (t) => {
  const page = await phone(t, true);
  await page.locator("input[type=email]").waitFor();
  assert.ok(await page.locator("form button").isDisabled());
  await page.getByText("重新加载", { exact: true }).waitFor({ timeout: 15000 });
});
test("a stalled init_state cannot block login or conceal a rejected password", async (t) => {
  const page = await phone(t);
  await page.fill("input[type=email]", "mobile@example.invalid");
  await page.fill("input[type=password]", "test-only");
  await page.locator("form button").click();
  await page.getByText("邮箱或密码不正确。", { exact: true }).waitFor();
  assert.equal(page.url(), origin + "/");
  assert.equal(await page.locator("form button").isEnabled(), true);
});
async function signIn(t, stall = false, blockAsset, accountGate, onRead) {
  const page = await phone(t, false, blockAsset);
  let submissions = 0;
  t.after(() => assert.equal(submissions, 1));
  const user = {
    id: "test-user",
    email: "mobile@example.invalid",
    user_metadata: {},
    app_metadata: {},
  };
  await page.route(
    "https://ciwaibtotispazfviims.supabase.co/**",
    async (route) => {
      const p = new URL(route.request().url()).pathname;
      if (p === "/auth/v1/token" && route.request().method() === "POST")
        submissions++;
      if (onRead && p !== "/auth/v1/token" && (await onRead(p, route))) return;
      if (stall && p === "/rest/v1/init_state") return;
      if (p === "/rest/v1/sales" && accountGate) await accountGate;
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
        }[p] ?? [];
      return route.fulfill({ json });
    },
  );
  await page.fill("input[type=email]", user.email);
  await page.fill("input[type=password]", "test-only");
  await page.locator("form button").click();
  return page;
}
test("a successful session opens the phone workbench and survives reload", async (t) => {
  const page = await signIn(t);
  await page
    .getByRole("heading", { name: "工作台", exact: true })
    .waitFor({ timeout: 8000 });
  await page.reload({ waitUntil: "commit" });
  await page
    .getByRole("heading", { name: "工作台", exact: true })
    .waitFor({ timeout: 8000 });
});
test("password recovery still opens the CRM reset form", async (t) => {
  const page = await phone(t);
  await page.getByText("忘记密码？", { exact: true }).click();
  await page.getByRole("button", { name: "重置密码" }).waitFor();
  assert.equal(new URL(page.url()).hash, "#/forgot-password");
  assert.equal(await page.locator("input[type=password]:visible").count(), 0);
});
test("a stalled session initialization offers recovery without another password submission", async (t) => {
  const page = await signIn(t, true);
  await page.getByText("重新加载", { exact: true }).waitFor({ timeout: 15500 });
  assert.equal(await page.locator("input[type=password]:visible").count(), 0);
});
test("the phone workbench and tabs work when large CRM bundles cannot download", async (t) => {
  const page = await signIn(
    t,
    false,
    (file) => file.endsWith(".js") && statSync(file).size > 950000,
  );
  await page.getByRole("heading", { name: "工作台", exact: true }).waitFor();
  const nav = page.getByRole("navigation", { name: "手机导航" });
  for (const name of ["订单", "消息", "我的", "首页"]) {
    const link = nav.getByRole("link", { name, exact: true });
    await link.click();
    if (name === "消息") await page.reload({ waitUntil: "commit" });
    await nav
      .locator('[aria-current="page"]')
      .filter({ hasText: name })
      .waitFor();
  }
  await page.getByRole("link", { name: "查找客户或产品" }).click();
  await page.getByText("该页面暂时无法加载，请稍后重试。").waitFor();
  assert.equal(await page.getByLabel("CRM 版本更新").count(), 0);
  await page.getByRole("link", { name: "返回工作台" }).click();
  await page.getByRole("heading", { name: "工作台", exact: true }).waitFor();
});
test("an interrupted stylesheet recovers once without submitting the password twice", async (t) => {
  let interrupted = false;
  const page = await signIn(t, false, (file) => {
    if (!interrupted && file.endsWith(".css")) {
      interrupted = true;
      return true;
    }
    return false;
  });
  await page
    .getByRole("heading", { name: "工作台", exact: true })
    .waitFor({ timeout: 8000 });
  assert.equal(interrupted, true);
});
test("a phone search opens the original CRM route and can return to the dashboard", async (t) => {
  const page = await signIn(t);
  await page.getByRole("link", { name: "查找客户或产品" }).click();
  await page.getByRole("heading", { name: "全局搜索", exact: true }).waitFor();
  await page.goBack();
  await page.getByRole("heading", { name: "工作台", exact: true }).waitFor();
});

test("a persistent download failure stops after one retry and names the failed stage", async (t) => {
  let attempts = 0;
  const page = await signIn(t, false, (file) => {
    if (file.endsWith("index.html")) attempts++;
    return file.endsWith(".css");
  });
  await page.getByText(/手机工作台样式未能加载/).waitFor({ timeout: 6500 });
  await page.getByRole("button", { name: "重新加载" }).waitFor();
  assert.equal(attempts, 2);
});
test("WebKit refetches an interrupted JS module on recovery", async (t) => {
  let attempts = 0;
  const page = await signIn(t, false, (file) => {
    if (file.includes("/previewWorkbench-") && file.endsWith(".js"))
      return ++attempts === 1;
    return false;
  });
  await page
    .getByRole("heading", { name: "工作台", exact: true })
    .waitFor({ timeout: 6500 });
  assert.ok(attempts >= 2);
});

test("phone assets load while the account is checked, without showing any records early", async (t) => {
  let requested = false;
  const { promise, resolve } = Promise.withResolvers();
  const page = await signIn(
    t,
    false,
    (file) => {
      if (file.includes("previewWorkbench-")) requested = true;
      return false;
    },
    promise,
  );
  try {
    await page.getByText(/正在读取账号资料/).waitFor();
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(requested, true);
    assert.equal(
      await page.getByRole("heading", { name: "工作台", exact: true }).count(),
      0,
    );
  } finally {
    resolve();
  }
  await page.getByRole("heading", { name: "工作台", exact: true }).waitFor();
});
test("a new standalone storage context explains the sign-in step", async (t) => {
  const page = await phone(t);
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "standalone", { value: true }),
  );
  await page.reload({ waitUntil: "commit" });
  await page.getByText(/主屏幕.*登录/).waitFor();
  assert.ok(await page.locator("input[type=password]").isVisible());
});

test("reopening the phone overlaps three slow authenticated reads, without duplicate requests", async (t) => {
  const paths = [
    "/auth/v1/user",
    "/rest/v1/sales",
    "/rest/v1/rpc/romiku_phone_source",
  ];
  const requests = [];
  let measuring = false;
  const page = await signIn(t, false, undefined, undefined, async (path) => {
    if (measuring && paths.includes(path)) {
      requests.push(path);
      await new Promise((r) => setTimeout(r, 1500));
    }
  });
  const home = page.getByRole("heading", { name: "工作台", exact: true });
  await home.waitFor();
  measuring = true;
  const start = Date.now();
  await page.reload({ waitUntil: "commit" });
  await home.waitFor({ timeout: 10000 });
  const elapsed = Date.now() - start;
  t.diagnostic(
    `three 1500 ms reads, reopen: ${elapsed} ms, requests: ${requests.join(", ")}`,
  );
  assert.deepEqual(requests.sort(), paths.sort());
  assert.ok(elapsed < 3500);
});
test("a pending user check never shows the workbench and offers an early retry", async (t) => {
  const page = await signIn(
    t,
    false,
    undefined,
    undefined,
    async (path) => path === "/auth/v1/user",
  );
  await page
    .getByRole("button", { name: "重新加载" })
    .waitFor({ timeout: 6500 });
  assert.equal(
    await page.getByRole("heading", { name: "工作台", exact: true }).count(),
    0,
  );
  assert.equal(await page.locator("input[type=password]:visible").count(), 0);
});
test("wrong user or disabled profile cannot open the preview", async (t) => {
  for (const [endpoint, json] of [
    ["/auth/v1/user", { id: "another-user" }],
    ["/rest/v1/sales", { id: 4, disabled: true, user_id: "test-user" }],
  ]) {
    const page = await signIn(
      t,
      false,
      undefined,
      undefined,
      async (p, route) => {
        if (p !== endpoint) return;
        await route.fulfill({ json });
        return true;
      },
    );
    await page.getByRole("button", { name: "重新加载" }).waitFor();
    assert.equal(
      await page.getByRole("heading", { name: "工作台", exact: true }).count(),
      0,
    );
  }
});

test("a slower reminder read completes without sending a second copy", async (t) => {
  let count = 0;
  const page = await signIn(t, false, undefined, undefined, async (path) => {
    if (path === "/rest/v1/rpc/romiku_phone_source") {
      count++;
      await new Promise((r) => setTimeout(r, 1200));
    }
  });
  await page.getByRole("heading", { name: "工作台", exact: true }).waitFor();
  assert.equal(count, 1);
});
test("a failed reminder prefetch can recover without signing in again", async (t) => {
  let count = 0;
  const page = await signIn(
    t,
    false,
    undefined,
    undefined,
    async (path, route) => {
      if (path === "/rest/v1/rpc/romiku_phone_source" && ++count === 1) {
        await route.fulfill({ status: 400, json: { message: "not ready" } });
        return true;
      }
    },
  );
  await page
    .getByRole("heading", { name: "工作台", exact: true })
    .waitFor({ timeout: 5000 });
  assert.equal(count, 2);
});

for (const failure of [
  "version",
  "shell",
  "persistent",
  "version-down",
  "mismatch",
]) {
  test("phone update handles immediate " + failure + " failure", async (t) => {
    const page = await signIn(t);
    await page.getByRole("heading", { name: "工作台", exact: true }).waitFor();
    const target = "d".repeat(40);
    let clicked = false,
      checks = 0,
      reads = 0,
      navigations = 0;
    await page.route(origin + "/version.json*", (route) => {
      if (clicked) checks++;
      if (
        clicked &&
        (failure === "version-down" || (checks === 1 && failure === "version"))
      )
        return route.abort();
      return route.fulfill({ json: { build: target } });
    });
    await page.route(origin + "/?*", (route) => {
      const req = route.request();
      if (new URL(req.url()).pathname !== "/") return route.fallback();
      if (req.isNavigationRequest()) {
        navigations++;
        return route.fulfill({
          contentType: "text/html",
          body: '<meta charset="utf-8"><h1>更新成功</h1>',
        });
      }
      reads++;
      if (failure === "persistent" || (failure === "shell" && reads === 1))
        return route.abort();
      return route.fulfill({
        contentType: "text/html",
        body:
          '<meta name="crm-build" content="' +
          (failure === "mismatch" ? "a".repeat(40) : target) +
          '">',
      });
    });
    await page.evaluate(() => globalThis.dispatchEvent(new Event("focus")));
    const update = page.getByRole("button", { name: "立即刷新" });
    await update.waitFor();
    clicked = true;
    await update.click();
    if (
      failure === "persistent" ||
      failure === "version-down" ||
      failure === "mismatch"
    ) {
      const message =
        failure === "version-down"
          ? /版本号检查失败/
          : failure === "mismatch"
            ? /页面与版本号还未同步/
            : /新版页面下载失败/;
      await page.getByText(message).waitFor({ timeout: 6500 });
      assert.equal(navigations, 0);
      assert.equal(
        reads,
        failure === "version-down" ? 0 : failure === "mismatch" ? 4 : 2,
      );
      await page
        .getByRole("heading", { name: "工作台", exact: true })
        .waitFor();
      await page.getByRole("button", { name: "重试", exact: true }).waitFor();
    } else {
      await page.getByText("更新成功").waitFor();
      assert.equal(navigations, 1);
      assert.equal(checks, failure === "version" ? 2 : 1);
      assert.equal(reads, failure === "shell" ? 2 : 1);
    }
  });
}

test("new reminder, save, notification deep link and edit do not need the full CRM bundle", async (t) => {
  const blocked = [];
  const page = await signIn(t, false, (file) => {
    if (
      file.endsWith(".js") &&
      (file.includes("/assets/App-") || statSync(file).size > 950000)
    ) {
      blocked.push(file);
      return true;
    }
    return false;
  });
  const home = page.getByRole("heading", { name: "工作台", exact: true });
  await home.waitFor();
  const owner = {
    id: 1,
    user_id: "test-user",
    first_name: "测试",
    disabled: false,
    administrator: true,
  };
  await page.route(
    "https://ciwaibtotispazfviims.supabase.co/rest/v1/sales*",
    (route) => {
      if (new URL(route.request().url()).searchParams.has("user_id"))
        return route.fallback();
      return route.fulfill({
        json: [owner],
        headers: {
          "content-range": "0-0/1",
          "access-control-expose-headers": "Content-Range",
        },
      });
    },
  );
  let row;
  const writes = [];
  await page.route(
    "https://ciwaibtotispazfviims.supabase.co/rest/v1/romiku_manual_tasks*",
    (route) => {
      const req = route.request();
      if (["POST", "PATCH"].includes(req.method())) {
        writes.push(req.method());
        const data = req.postDataJSON();
        row = {
          id: "task-1",
          ...row,
          ...(Array.isArray(data) ? data[0] : data),
        };
      }
      const single = req.headers().accept?.includes("vnd.pgrst.object");
      return route.fulfill({
        json: single ? row : [row],
        headers: {
          "content-range": "0-0/1",
          "access-control-expose-headers": "Content-Range",
        },
      });
    },
  );
  await page.getByRole("button", { name: "新建", exact: true }).click();
  await page.getByRole("link", { name: "新建提醒" }).click();
  const heading = (name) => page.getByRole("heading", { name, exact: true });
  await heading("新建手动任务").waitFor();
  assert.equal(await page.getByLabel("任务负责人").inputValue(), owner.user_id);
  await page.getByLabel("任务标题").fill("手机提醒测试");
  const date = page.locator("input[type=datetime-local]");
  await date.click();
  await page.getByRole("button", { name: "今天", exact: true }).click();
  await date.click();
  await page.getByLabel("截止日期时间", { exact: true }).fill("14:32");
  assert.match(await date.inputValue(), /T14:32/);
  await page.getByLabel("提前提醒").selectOption("10");
  await page.getByLabel("重复提醒").selectOption("day");
  await page.route(
    "https://ciwaibtotispazfviims.supabase.co/rest/v1/romiku_manual_tasks*",
    (route) =>
      route.fulfill({ status: 400, json: { message: "模拟保存失败" } }),
    { times: 1 },
  );
  await page.getByRole("button", { name: "保存任务" }).click();
  await page.getByRole("alert").filter({ hasText: "模拟保存失败" }).waitFor();
  assert.equal(await page.getByLabel("任务标题").inputValue(), "手机提醒测试");
  assert.match(await date.inputValue(), /T14:32/);
  await page.getByRole("button", { name: "保存任务" }).click();
  await heading("编辑手动任务").waitFor();
  assert.deepEqual(writes, ["POST"]);
  assert.equal(row.owner_id, owner.user_id);
  assert.equal(row.title, "手机提醒测试");
  const saved = new Date(row.due_at);
  assert.equal(saved.getHours(), 14);
  assert.equal(saved.getMinutes(), 32);
  assert.deepEqual(row.recurrence, { early: 10, repeat: "day" });
  assert.equal(new URL(page.url()).hash, "#/calendar/tasks/task-1");
  // A cold push link may load the task before the phone badge data arrives.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "setAppBadge", {
      value: async () => {
        globalThis.document.documentElement.dataset.badgeReady = "true";
      },
    });
  });
  const gate = Promise.withResolvers();
  const arrived = page.waitForResponse((r) =>
    r.url().endsWith("/rpc/romiku_phone_source"),
  );
  await page.route(
    "https://ciwaibtotispazfviims.supabase.co/rest/v1/rpc/romiku_phone_source",
    async (route) => {
      await gate.promise;
      return route.fallback();
    },
    { times: 1 },
  );
  await page.reload({ waitUntil: "commit" });
  await heading("编辑手动任务").waitFor();
  assert.equal(await page.getByLabel("任务标题").inputValue(), row.title);
  await page.getByLabel("任务标题").fill("修改测试");
  gate.resolve();
  await arrived;
  await page
    .locator("html[data-badge-ready=true]")
    .waitFor({ state: "attached" });
  await page.getByLabel("任务标题").waitFor();
  assert.equal(await page.getByLabel("任务标题").inputValue(), "修改测试");
  await page.getByRole("button", { name: "保存任务" }).click();
  await page.getByText("任务已保存。").waitFor();
  assert.deepEqual(writes, ["POST", "PATCH"]);
  assert.equal(row.title, "修改测试");
  await page.getByRole("link", { name: "手动任务", exact: true }).click();
  await heading("手动任务").waitFor();
  await page.getByRole("link", { name: "修改测试" }).waitFor();
  await page.getByRole("link", { name: "工作台", exact: true }).first().click();
  await home.waitFor();
  assert.deepEqual(blocked, []);
});
