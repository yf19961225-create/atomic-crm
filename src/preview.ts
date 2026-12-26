// Keep the first phone visit independent of the CRM bundle and init_state.
// Verify the session and account before mounting any business screen.
import type { Source } from "../supabase/functions/_shared/romikuPhone";
import { getSupabaseClient } from "./components/atomic-crm/providers/supabase/supabase";
import {
  getAuthProvider,
  getIsInitialized,
  verifyPhoneIdentity,
} from "./components/atomic-crm/providers/supabase/authProvider";
import { authErrorMessage } from "./components/romiku/branding/authError";

const start = document.querySelector<HTMLElement>("#phone-start")!;
const form = start.querySelector("form")!;
const statusText = start.querySelector("p")!;
const submit = form.querySelector("button")!;
const retry = start.querySelector<HTMLButtonElement>("#phone-retry")!;
let timer: number;

function report(message: string) {
  window.clearTimeout(timer);
  statusText.textContent = message;
  retry.hidden = false;
}

function pending(message: string) {
  window.clearTimeout(timer);
  statusText.textContent = message;
  retry.hidden = true;
  timer = window.setTimeout(() => {
    if (start.isConnected)
      report(message + " 等待时间较长，请检查网络或重新加载。");
  }, 4000);
}

// A newly installed worker did not control the first navigation. Store only
// the public, unmodified HTML response, never the signed-in DOM or API replies.
async function warmPhoneShell() {
  if (!("caches" in window) || !("serviceWorker" in navigator)) return;
  const cache = await caches.open("romiku-app-shell");
  const matches = async (response?: Response) => {
    if (
      !response?.ok ||
      !response.headers.get("Content-Type")?.includes("text/html")
    )
      return false;
    const doc = new DOMParser().parseFromString(
      await response.text(),
      "text/html",
    );
    return (
      doc.querySelector<HTMLMetaElement>('meta[name="crm-build"]')?.content ===
      import.meta.env.VITE_APP_BUILD_SHA
    );
  };
  if (await matches(await cache.match("/"))) return;
  const shell = await fetch("/", {
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (await matches(shell.clone())) await cache.put("/", shell);
}

// This RPC independently checks auth.uid(), the role and the enabled sales
// account. Keep its result in memory and expose it only after verification.
async function firstPhoneSource(uid: string) {
  try {
    const { data, error } = await getSupabaseClient()
      .rpc("romiku_phone_source")
      .abortSignal(AbortSignal.timeout(12000));
    if (error || data?.uid !== uid) return null;
    return data as Source;
  } catch {
    return null;
  }
}

async function openCRM() {
  form.hidden = true;
  start.querySelector("h1")!.textContent = "打开工作台";
  start.dataset.ready = "true";
  if (start.hidden) {
    try {
      await import("./main");
    } catch {
      start.hidden = false;
      report("完整 CRM 加载失败，请重新加载。");
    }
    return;
  }
  // Start fetching code while validating the account. A failed download
  // must not cause an unhandled rejection while auth is still pending.
  const assets = import("./previewWorkbench").then(
    (module) => ({ module }),
    (error: unknown) => ({ error }),
  );
  const auth = getAuthProvider();
  pending("正在连接数据服务…");
  try {
    if (!(await getIsInitialized())) {
      report("暂时无法确认数据库状态，请稍后重新加载。");
      return;
    }
    await auth.checkAuth({});
  } catch {
    report("无法验证登录状态，请重新加载。");
    return;
  }
  pending("正在读取账号资料…");
  const session = await getSupabaseClient()
    .auth.getSession()
    .then(({ data }) => data.session)
    .catch(() => null);
  if (!session) {
    report("登录状态已失效，请重新加载。");
    return;
  }
  const source = firstPhoneSource(session.user.id);
  const identity = await verifyPhoneIdentity(session).catch(() => null);
  if (identity?.id == null) {
    report("无法读取账号资料，请重新加载。");
    return;
  }
  pending("正在打开手机工作台…");
  const retryKey = "romiku:preview-start:" + import.meta.env.VITE_APP_BUILD_SHA;
  try {
    const loaded = await assets;
    if ("error" in loaded) throw loaded.error;
    const current = await getSupabaseClient().auth.getSession();
    if (current.data.session?.user.id !== session.user.id) {
      report("登录账号已变化，请重新加载。");
      return;
    }
    loaded.module.mount(auth, identity, source);
    void warmPhoneShell().catch(() => {
      /* Online navigation still works without storage. */
    });
    try {
      sessionStorage.removeItem(retryKey);
    } catch {
      /* storage unavailable */
    }
  } catch (error) {
    // Safari retains a failed module in this document's module map.
    // Retry once in a new document, using only the existing session.
    const style =
      error instanceof Error && /CSS|stylesheet/i.test(error.message);
    let canRetry = false;
    try {
      if (!sessionStorage.getItem(retryKey) && navigator.onLine) {
        sessionStorage.setItem(retryKey, "1");
        canRetry = true;
      }
    } catch {
      /* Never auto-reload without a working loop guard. */
    }
    if (canRetry) {
      pending("工作台下载中断，正在自动重试…");
      window.setTimeout(() => location.reload(), 650);
      return;
    }
    report(
      style
        ? "手机工作台样式未能加载，请切换网络后重试。"
        : "手机工作台程序未能启动，请切换网络后重试。",
    );
  }
}

async function prepare() {
  if (start.hidden) return openCRM();
  start.dataset.ready = "true";
  form.hidden = true;
  pending("正在恢复登录状态…");
  const { data, error } = await getSupabaseClient().auth.getSession();
  window.clearTimeout(timer);
  if (error) throw error;
  if (data.session) return openCRM();
  form.hidden = false;
  retry.hidden = true;
  statusText.textContent =
    (navigator as Navigator & { standalone?: boolean }).standalone ||
    matchMedia("(display-mode: standalone)").matches
      ? "从主屏幕打开时，请在这里登录账号。"
      : "";
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    pending("正在登录…");
    const password = form.querySelector<HTMLInputElement>(
      'input[type="password"]',
    )!;
    try {
      await getAuthProvider().login({
        email: form
          .querySelector<HTMLInputElement>('input[type="email"]')!
          .value.trim(),
        password: password.value,
      });
    } catch (error) {
      window.clearTimeout(timer);
      retry.hidden = true;
      statusText.textContent = authErrorMessage(
        error,
        "登录失败，请检查网络后重试。",
      );
      submit.disabled = false;
      return;
    }
    password.value = "";
    if (location.hash === "#/login")
      history.replaceState(null, "", location.pathname + location.search);
    await openCRM();
  };
  submit.disabled = false;
}

void prepare().catch(() => report("登录服务暂时无法连接，请重新加载。"));
