import { ApolloCredits } from "./ApolloCredits";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, FileUp, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  apolloGroup,
  domainOf,
  type ApolloAudit,
  type ApolloRow,
  type ApolloPerson,
} from "../../../../../shared/apollo";
import { requestArchive } from "./loadArchive";
import type { Buyer } from "./archive";
import { readCandidates } from "./apolloCsv";

function Person({ p }: { p: ApolloPerson }) {
  return (
    <div className="min-w-0 space-y-1 text-sm">
      <div className="flex gap-2 items-center flex-wrap">
        <strong>{p.name}</strong>
        <span className="rounded bg-indigo-50 text-indigo-800 px-1.5 text-xs">
          {apolloGroup(p.title) || "岗位待核"}
        </span>
      </div>
      <p>
        {p.title} · {p.company}
      </p>
      <p className="text-xs text-slate-600">
        {p.emailHint ? (
          <>
            <span className="select-all text-indigo-700">{p.emailHint}</span> ·{" "}
            {p.sourceStatus || "待核实"}
          </>
        ) : (
          "未取得可核对的工作邮箱"
        )}{" "}
        · 本人 WhatsApp 未核实
      </p>
      <a
        className="text-xs text-indigo-700 inline-flex items-center"
        target="_blank"
        rel="noreferrer noopener"
        href={p.source}
      >
        核对来源 <ArrowUpRight size={13} />
      </a>
    </div>
  );
}
function Review({
  audit,
  selected,
}: {
  audit: ApolloAudit;
  selected: Buyer[];
}) {
  const [sample, setSample] = useState(!selected.length);
  const [only, filter] = useState(false);
  const [message, say] = useState("");
  const [csv, apply] = useState(new Map<string, ApolloPerson>());
  const [remote, update] = useState(new Map<string, ApolloPerson[]>());
  const [busy, setBusy] = useState(false);
  const query = useRef<AbortController | null>(null);
  useEffect(() => () => query.current?.abort(), []);
  const selection = selected.map(({ summary: p }): ApolloRow => {
    const reviewed = audit.rows.find((x) => x.id === p.id);
    return reviewed ?? { id: p.id, name: p.name, domain: domainOf(p.website) };
  });
  const rows = sample ? audit.rows : selection;
  const domains = Array.from(
    new Set(rows.map((x) => x.domain).filter(Boolean)),
  );
  const shown = rows.map((r) => {
    const local = csv.get(r.id) ?? r.candidate;
    const list = remote.get(r.id) ?? [];
    return {
      ...r,
      people: local
        ? [local, ...list.filter((v) => v.name !== local.name)]
        : list,
    };
  });
  const hits = shown.filter((r) => r.people.length);
  const buyers = hits.filter((r) =>
    r.people.some((p) => apolloGroup(p.title) === "采购 / 进口"),
  );
  const mail = hits.filter((r) => r.people.some((p) => p.emailHint));
  const verified = mail.filter((r) =>
    r.people.some((p) => p.emailHint && p.sourceStatus === "Apollo 标记已验证"),
  );
  const file = useRef<HTMLInputElement>(null);
  async function upload(f: File) {
    setBusy(true);
    try {
      if (f.size > 2000000) throw Error("文件超过 2 MB");
      const result = readCandidates(await f.text(), rows);
      apply(result.matches);
      say(
        "已按唯一企业域名匹配 " +
          result.matches.size +
          " 家，跳过 " +
          result.skipped +
          " 条。只在本次弹窗中显示，请核对所属公司。",
      );
    } catch (e) {
      say(e instanceof Error ? e.message : "读取失败");
    } finally {
      setBusy(false);
    }
  }
  async function run() {
    const c = new AbortController();
    query.current = c;
    setBusy(true);
    try {
      for (const [index, domain] of domains.entries()) {
        if (c.signal.aborted) return;
        const target = rows.filter((r) => r.domain === domain);
        if (target.length !== 1 || remote.has(target[0].id)) continue;
        say("仅搜索岗位 · " + (index + 1) + " / " + domains.length);
        const resp = await requestArchive(
          "?apollo=search&domain=" + encodeURIComponent(domain),
          c.signal,
        );
        const result = await resp.json();
        if (result.status !== "ok" || !Array.isArray(result.candidates)) {
          say(
            result.status === "limited"
              ? "Apollo 限流，稍后可继续。"
              : result.status === "denied"
                ? "当前账号未获人员搜索权限。"
                : "Apollo 暂不可用，已保留现有结果。",
          );
          return;
        }
        update((prev) => new Map(prev).set(target[0].id, result.candidates));
      }
      say("搜索结束。仅查询唯一域名的候选人，需确认当前任职。");
    } catch {
      say(c.signal.aborted ? "已停止，可继续查询。" : "请求失败，稍后可继续。");
    } finally {
      setBusy(false);
      query.current = null;
    }
  }
  return (
    <>
      <div className="flex gap-2 flex-wrap items-center">
        {selected.length > 0 &&
          [false, true].map((t) => (
            <Button
              type="button"
              key={String(t)}
              disabled={busy}
              variant={sample === t ? "default" : "outline"}
              size="sm"
              onClick={() => {
                setSample(t);
                filter(false);
                say("");
                apply(new Map());
                update(new Map());
              }}
            >
              {t ? "样本复核" : "已选企业 " + selected.length}
            </Button>
          ))}
        <span className="text-xs text-slate-500">
          {sample ? audit.date + " · " : ""}
          {audit.available ? "搜索接口已配置" : "网页查询 · API 未开通"}
        </span>
      </div>
      <ApolloCredits missing={hits.length - mail.length} />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {(
          [
            ["企业", rows.length],
            ["岗位候选", hits.length],
            ["采购 / 进口", buyers.length],
            ["工作邮箱线索", mail.length],
          ] as const
        ).map(([title, count]) => (
          <div
            key={title}
            className="rounded-xl bg-indigo-50 px-3 py-2 text-indigo-950"
          >
            <span className="text-xs">{title}</span>
            <div className="text-xl font-semibold tabular-nums">{count}</div>
          </div>
        ))}
      </div>
      <p className="text-xs text-slate-600">
        {sample && rows.length > 0 && (
          <>
            此前 {rows.filter((r) => r.previous?.named).length} 家找到具名人员，
            {rows.filter((r) => r.previous?.buyer).length} 家有采购岗位线索，
            {rows.filter((r) => r.previous?.email).length} 家有个人工作邮箱。
            <br />
          </>
        )}
        本次邮箱中 Apollo 标记已验证 {verified.length} 家，待核实{" "}
        {mail.length - verified.length}{" "}
        家。按企业去重，采购岗位含协调员，采购决定权待核实。普通手机号不计入
        WhatsApp。
      </p>
      <div className="flex flex-wrap gap-2 items-center">
        {audit.available && domains.length > 0 && (
          <Button
            size="sm"
            type="button"
            disabled={busy && !query.current}
            onClick={() => (query.current ? query.current.abort() : void run())}
          >
            {busy ? "停止" : "搜索岗位"}
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          disabled={!domains.length}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(domains.join("\n"));
              say(
                "已复制 " +
                  domains.length +
                  " 个域名，粘贴到 Apollo 的公司包含清单即可。",
              );
            } catch {
              say("未获得剪贴板权限，请手动复制域名。");
            }
          }}
        >
          复制域名 ({domains.length})
        </Button>
        <Button asChild size="sm" variant="outline">
          <a
            href="https://app.apollo.io/#/people"
            target="_blank"
            rel="noreferrer noopener"
          >
            打开 Apollo
            <ArrowUpRight size={14} />
          </a>
        </Button>
        <input
          type="file"
          className="hidden"
          aria-label="Apollo CSV"
          ref={file}
          accept=".csv"
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (f) void upload(f);
          }}
        />
        <Button size="sm" disabled={busy} onClick={() => file.current?.click()}>
          <FileUp size={15} />
          读取 CSV
        </Button>
        <label className="flex items-center gap-1 text-xs">
          <input
            type="checkbox"
            checked={only}
            onChange={(e) => filter(e.target.checked)}
          />
          只看有候选的企业
        </label>
      </div>
      {message && (
        <p role="status" className="text-xs text-indigo-700">
          {message}
        </p>
      )}
      <div className="divide-y border-t">
        {(only ? hits : shown).map((r) => (
          <div key={r.id} className="py-3 grid sm:grid-cols-[34%_1fr] gap-2">
            <div className="min-w-0">
              <strong className="text-sm">{r.name}</strong>
              <p className="text-xs text-slate-500">
                {r.domain || "按公司名核对"}
              </p>
            </div>
            <div className="min-w-0 space-y-2">
              {r.people.map((p) => (
                <Person key={p.name + p.title} p={p} />
              ))}
              {r.note && <p className="text-xs text-slate-600">{r.note}</p>}
              {!r.note && !r.people.length && (
                <p className="text-xs text-slate-600">
                  {remote.has(r.id) ? "未找到匹配的目标岗位" : "暂无匹配记录"}
                </p>
              )}
            </div>
          </div>
        ))}
        {only && !hits.length && (
          <p className="py-4 text-sm">尚未匹配到岗位候选人。</p>
        )}
      </div>
    </>
  );
}
export function ApolloPanel({ selected }: { selected: Buyer[] }) {
  const [open, set] = useState(false);
  const result = useQuery({
    queryKey: ["apollo-preview-review"],
    enabled:
      open &&
      (import.meta.env.VITE_DEPLOYMENT_ENV === "production" ||
        import.meta.env.VITE_DEPLOYMENT_ENV === "preview"),
    queryFn: async ({ signal }): Promise<ApolloAudit> => {
      const r = await requestArchive("?apollo=review", signal);
      const a = await r.json();
      if (!Array.isArray(a.rows)) throw Error();
      return a;
    },
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (
    import.meta.env.VITE_DEPLOYMENT_ENV !== "production" &&
    import.meta.env.VITE_DEPLOYMENT_ENV !== "preview"
  )
    return null;
  return (
    <Dialog open={open} onOpenChange={set}>
      <Button type="button" variant="outline" onClick={() => set(true)}>
        <UsersRound size={16} />
        Apollo 找人
      </Button>
      <DialogContent className="wa-dialog sm:max-w-3xl max-h-[86dvh] overflow-y-auto [overflow-wrap:anywhere]">
        <DialogTitle>Apollo · 岗位与联系线索</DialogTitle>
        <DialogDescription>
          核对网页查询结果或读取 Apollo 导出的
          CSV。只在此处展示，不加入跟进，不发消息。
        </DialogDescription>
        {result.isError ? (
          <p role="alert">无法读取核对资料，请检查管理员登录状态。</p>
        ) : result.data ? (
          <Review audit={result.data} selected={selected} />
        ) : (
          <p>正在读取核对资料…</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
