import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { AuthProvider, UserIdentity } from "ra-core";
import { QueryClient } from "@tanstack/react-query";
import Workspace from "./previewRoutes";
import {
  preferences,
  type Source,
} from "../supabase/functions/_shared/romikuPhone";
import "./index.css";

export function mount(
  auth: AuthProvider,
  identity: UserIdentity,
  source: Promise<Source | null>,
) {
  const client = new QueryClient();
  client.setQueryData(["auth", "getIdentity"], identity);
  // Share the in-flight read with PhoneFrame. If it fails, the normal
  // query can retry. The regular refresh timer and manual refresh stay active.
  const key = ["romiku-phone", identity.id];
  client.setQueryDefaults(key, { refetchOnMount: false });
  void client.prefetchQuery({
    queryKey: key,
    queryFn: async () => {
      const data = await source;
      if (!data) throw new Error("提醒加载失败");
      return { ...data, prefs: preferences(data.prefs) };
    },
    retry: false,
  });
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <Workspace auth={auth} client={client} />
      {import.meta.env.VITE_DEPLOYMENT_ENV === "preview" && (
        <div
          aria-label="Preview 数据源"
          className="pointer-events-none fixed bottom-2 right-2 z-50 rounded bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-950 shadow"
        >
          PREVIEW · Supabase {import.meta.env.VITE_SUPABASE_PROJECT_REF}
        </div>
      )}
    </StrictMode>,
  );
}
