import {
  useEffect,
  useState,
  type ComponentType,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  HashRouter,
  Link,
  Route,
  Routes,
  useLocation,
  matchPath,
} from "react-router";
import { AuthContext, DataProviderContext, type AuthProvider } from "ra-core";
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getDataProvider } from "./components/atomic-crm/providers/supabase/dataProvider";
import {
  ManualTaskList,
  ManualTaskPage,
} from "./components/romiku/calendar/ManualTasks";
import { getSupabaseClient } from "./components/atomic-crm/providers/supabase/supabase";
import { RomikuLayout } from "./components/romiku/layout/RomikuLayout";
import PhoneFrame from "./components/romiku/mobile/PhoneFrame";
import { AppUpdate } from "./components/romiku/updates/AppUpdate";

// Use the existing task pages, data provider and validation even when the
// full desktop bundle is unavailable. A push can open a task directly.
function PhoneTasks() {
  const [provider] = useState(getDataProvider);
  return (
    <DataProviderContext.Provider value={provider}>
      <Routes>
        <Route path="/calendar/tasks" element={<ManualTaskList />} />
        <Route path="/calendar/tasks/:id" element={<ManualTaskPage />} />
      </Routes>
    </DataProviderContext.Provider>
  );
}

// Keep the original phone views and their query cache mounted between tabs.
// Hand off to the normal CRM router once another screen is requested.
function PhoneRoutes({
  open,
}: {
  open: Dispatch<SetStateAction<ComponentType | undefined>>;
}) {
  const { pathname, search } = useLocation();
  const task = matchPath("/calendar/tasks/:id?", pathname);
  const full =
    pathname === "/"
      ? new URLSearchParams(search).get("phone") === "classic"
      : !task;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!full) {
      setFailed(false);
      return;
    }
    let active = true;
    const timeout = window.setTimeout(() => setFailed(true), 15000);
    void import("./App")
      .then((module) => {
        if (!active) return;
        if (module?.default) open(() => module.default);
        else setFailed(true);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [full, open]);
  if (full)
    return (
      <main className="p-6 text-center" role="status">
        <p>
          {failed ? "该页面暂时无法加载，请稍后重试。" : "正在打开业务页面…"}
        </p>
        {failed && (
          <button className="p-4" onClick={() => location.reload()}>
            重新加载
          </button>
        )}
        <Link className="inline-block p-4 text-indigo-700" to="/" replace>
          返回工作台
        </Link>
      </main>
    );
  return (
    <>
      <AppUpdate />
      <RomikuLayout>
        <PhoneFrame keepEditorMounted={!!task}>
          {task ? (
            <PhoneTasks />
          ) : (
            <Link to="/?phone=classic">打开完整工作台</Link>
          )}
        </PhoneFrame>
      </RomikuLayout>
    </>
  );
}

export default function Workspace({
  auth,
  client,
}: {
  auth: AuthProvider;
  client: QueryClient;
}) {
  const [App, setApp] = useState<ComponentType>();
  useEffect(() => {
    if (App) return;
    const { data } = getSupabaseClient().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") location.reload();
    });
    return () => data.subscription.unsubscribe();
  }, [App]);
  if (App)
    return (
      <>
        <AppUpdate />
        <App />
      </>
    );
  return (
    <AuthContext.Provider value={auth}>
      <QueryClientProvider client={client}>
        <HashRouter>
          <PhoneRoutes open={setApp} />
        </HashRouter>
      </QueryClientProvider>
    </AuthContext.Provider>
  );
}
