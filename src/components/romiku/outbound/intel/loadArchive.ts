import { useQuery } from "@tanstack/react-query";
import { getSupabaseClient } from "@/components/atomic-crm/providers/supabase/supabase";
import { indexCompany, type Company } from "./archive";
export async function requestArchive(query = "", signal?: AbortSignal) {
  if (
    import.meta.env.VITE_DEPLOYMENT_ENV !== "production" &&
    import.meta.env.VITE_DEPLOYMENT_ENV !== "preview"
  )
    throw Error("当前环境未启用外贸开发");
  const {
    data: { session },
  } = await getSupabaseClient().auth.getSession();
  if (!session) throw Error("请重新登录 CRM。");
  const r = await fetch("/api/wyd-archive" + query, {
    cache: "no-store",
    redirect: "error",
    headers: { Authorization: "Bearer " + session.access_token },
    signal: signal ?? AbortSignal.timeout(30000),
  });
  if (!r.ok)
    throw Error(
      r.status === 403
        ? "仅管理员可查看 WYD 档案。"
        : r.status === 401
          ? "请重新登录 CRM。"
          : r.status === 422
            ? "匹配明细过多，请加上企业税号再查。"
            : query.includes("research=map")
              ? "地图服务暂时不可用，请稍后再查。"
              : query.includes("research=web")
                ? "本轮官网均无法读取，请稍后重试。"
                : query
                  ? "官方数据暂时无法读取，请稍后重试。"
                  : "WYD 档案暂时不可用。",
    );
  return r;
}
export async function loadArchive() {
  const r = await requestArchive();
  return ((await r.json()) as Company[])
    .map(indexCompany)
    .sort(
      (a, b) =>
        (b.summary.score ?? 0) - (a.summary.score ?? 0) ||
        b.summary.china - a.summary.china ||
        b.summary.count - a.summary.count,
    );
}

export function useArchive() {
  return useQuery({
    queryKey: ["wyd-private-preview"],
    queryFn: loadArchive,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
}
