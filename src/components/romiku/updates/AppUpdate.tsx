import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { hasAppDraft, useHasAppDraft } from "./drafts";
import {
  AppUpdateError,
  fetchAppVersion,
  refreshApp,
  watchAppWorker,
} from "./version";

const retryUpdates =
  import.meta.env.VITE_DEPLOYMENT_ENV === "preview" ||
  import.meta.env.VITE_DEPLOYMENT_ENV === "production";

function updateFailure(stage: string) {
  if (retryUpdates) {
    if (stage === "version-fetch")
      return "版本号检查失败，已保留当前页面。请检查网络后重试。";
    if (stage === "shell-fetch")
      return "新版页面下载失败，已保留当前页面。请检查网络后重试。";
    if (stage === "shell-version")
      return "新版页面与版本号还未同步，已保留当前页面。请稍后重试。";
  }
  return "新版本暂时加载失败，请稍后重试。";
}

export function AppUpdate({
  currentBuild = import.meta.env.VITE_APP_BUILD_SHA,
  fetchVersion = fetchAppVersion,
  refresh = refreshApp,
  watchWorker = watchAppWorker,
}: {
  currentBuild?: string;
  fetchVersion?: () => Promise<string>;
  refresh?: (
    canRefresh: () => boolean,
    reload?: (url?: string) => void,
    expectedBuild?: string,
  ) => Promise<void> | void;
  watchWorker?: (onUpdate: () => void) => () => void;
}) {
  const [available, setAvailable] = useState(false);
  const [later, setLater] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [remoteBuild, setRemoteBuild] = useState("");
  const dirty = useHasAppDraft();
  useEffect(() => {
    // The user has already accepted this exact build. Finish the worker
    // update on the new page so its start URL cannot reopen an old shell.
    if (
      new URLSearchParams(window.location.search).get("__crm_update") !==
        currentBuild ||
      dirty ||
      !("serviceWorker" in navigator)
    )
      return;
    let disposed = false;
    let registration: ServiceWorkerRegistration | undefined;
    let installing: ServiceWorker | null = null;
    let ready = false;
    let sent = false;
    const activate = () => {
      if (disposed || !ready || sent || hasAppDraft()) return;
      if (registration?.waiting) {
        sent = true;
        registration.waiting.postMessage({ type: "SKIP_WAITING" });
      }
    };
    const watch = () => {
      installing?.removeEventListener("statechange", activate);
      installing = registration?.installing ?? null;
      installing?.addEventListener("statechange", activate);
      activate();
    };
    void (async () => {
      try {
        if ((await fetchVersion()) !== currentBuild || disposed) return;
        registration = await navigator.serviceWorker.getRegistration("/");
        if (!registration || disposed) return;
        registration.addEventListener("updatefound", watch);
        await registration.update();
        ready = true;
        watch();
      } catch {
        // The new shell is already usable; a later worker check can retry.
      }
    })();
    return () => {
      disposed = true;
      registration?.removeEventListener("updatefound", watch);
      installing?.removeEventListener("statechange", activate);
    };
  }, [currentBuild, dirty, fetchVersion]);
  useEffect(() => {
    let disposed = false,
      pending = false;
    const announce = () => {
      if (!disposed) setAvailable(true);
    };
    const check = async () => {
      if (document.visibilityState !== "visible" || pending || !currentBuild)
        return;
      pending = true;
      try {
        const remote = await fetchVersion();
        if (remote !== currentBuild) {
          setRemoteBuild(remote);
          announce();
          if (import.meta.env.PROD && "serviceWorker" in navigator) {
            const registration =
              await navigator.serviceWorker.getRegistration("/");
            await registration?.update();
          }
        }
      } catch {
        /* A failed check is not evidence of a new build. */
      } finally {
        pending = false;
      }
    };
    const preload = (event: Event) => {
      event.preventDefault();
      announce();
    };
    const unwatch = watchWorker(() => void check());
    const timer = window.setInterval(() => void check(), 60000);
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("vite:preloadError", preload);
    void check();
    return () => {
      disposed = true;
      clearInterval(timer);
      unwatch();
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("vite:preloadError", preload);
    };
  }, [currentBuild, fetchVersion, watchWorker]);
  if (!available) return null;
  return (
    <aside
      role="status"
      aria-label="CRM 版本更新"
      className="fixed inset-x-2 top-2 z-[100] mx-auto max-w-2xl space-y-2 rounded border bg-background p-3 shadow-lg"
      data-current-build={currentBuild}
      data-remote-build={remoteBuild}
    >
      <p>
        {dirty
          ? "发现新版本。当前有未保存内容，请保存或取消后再刷新。"
          : "发现 CRM 新版本"}
      </p>
      {!dirty && (
        <p className="text-sm text-muted-foreground">
          刷新后可使用最新功能和数据更新逻辑。
        </p>
      )}
      {failure && <p role="alert">{failure}</p>}
      {dirty ? (
        <Button
          variant="outline"
          onClick={() => setLater(true)}
          disabled={later}
        >
          {later ? "已保留当前编辑" : "稍后刷新"}
        </Button>
      ) : (
        <Button
          disabled={busy}
          onClick={async () => {
            if (hasAppDraft()) return;
            setBusy(true);
            setFailure("");
            try {
              // A worker or chunk error can announce an update before the
              // version check has populated remoteBuild. Confirm the target
              // at click time so refresh never falls back to a blind reload.
              let targetBuild: string;
              try {
                targetBuild = await fetchVersion();
              } catch (error) {
                if (!retryUpdates) throw error;
                await new Promise((resolve) => window.setTimeout(resolve, 350));
                if (hasAppDraft()) return;
                targetBuild = await fetchAppVersion(true).catch((cause) => {
                  throw new AppUpdateError("version-fetch", cause);
                });
              }
              if (hasAppDraft()) return;
              if (targetBuild === currentBuild) {
                setAvailable(false);
                return;
              }
              setRemoteBuild(targetBuild);
              await refresh(() => !hasAppDraft(), undefined, targetBuild);
            } catch (error) {
              const stage =
                error instanceof AppUpdateError ? error.stage : "unknown";
              console.warn(`[CRM update] failed at ${stage}`);
              setFailure(updateFailure(stage));
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "正在准备更新…" : failure ? "重试" : "立即刷新"}
        </Button>
      )}
    </aside>
  );
}
