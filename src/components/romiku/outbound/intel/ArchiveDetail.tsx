import { Decision } from "./Decision";
import { zhSummary } from "./bilingual";
import { SourceLink, TradeLinks } from "./TradeSearch";
import { sunatIndex, sunatFile } from "../../../../../shared/tradeSources";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { bills, statement, type Profile, type Buyer } from "./archive";
import { useArchive } from "./loadArchive";

function Evidence({ profile }: { profile: Profile }) {
  const t = profile.trace;
  if (!t) return null;
  return (
    <div className="space-y-1 text-sm">
      <strong>
        {t.source} · {t.period} · HS {t.hs}
      </strong>
      <p>
        {t.source === "DIAN"
          ? "原表第 " + t.row + " 行 · 主要进口编码 " + t.codes?.join("、")
          : "首条匹配明细在原表第 " + t.row + " 条"}
      </p>
      <p className="text-xs text-muted-foreground">
        核对时间 {new Date(t.fetchedAt).toLocaleString("zh-CN")} ·
        官方文件可能更新，复核时请对照税号。
      </p>
      <TradeLinks co={t.source === "DIAN"} file={t.file} />
    </div>
  );
}
export function LinkedArchive({ profile }: { profile: Profile }) {
  const query = useArchive();
  const b = query.data?.find((x) => x.summary.id === profile.id);
  if (profile.trace || profile.finding)
    return (
      <section className="space-y-3">
        <strong>加入跟进时的查询摘要</strong>
        <p>
          {profile.tax} · {statement(profile)}
        </p>
        <Decision
          profile={{
            ...profile,
            person: b?.summary.person ?? profile.person,
            clue: b?.summary.clue ?? profile.clue,
          }}
        />
        <Evidence profile={profile} />
        {b && (
          <details>
            <summary>另查看已有历史档案</summary>
            <ArchiveDetail buyer={b} nested />
          </details>
        )}
      </section>
    );
  if (b) return <ArchiveDetail buyer={b} />;
  return (
    <p>
      {profile.tax} · {statement(profile)}
      <br />
      {query.isPending
        ? "正在读取资料…"
        : "无法读取逐票档案，仅显示加入跟进时的摘要。"}
    </p>
  );
}
export function ArchiveDetail({
  buyer,
  nested = false,
}: {
  buyer: Buyer;
  nested?: boolean;
}) {
  const { summary: a, history, lines } = buyer;
  const [keyword, search] = useState(""),
    [china, filter] = useState(false),
    [limit, show] = useState(12),
    [originals, setOriginals] = useState(true);
  const results = lines.filter(
    (x) =>
      (!china || x.origin === "CN") &&
      [x.date, x.key, x.description, x.origin, zhSummary(x.description)]
        .join(" ")
        .toLowerCase()
        .includes(keyword.trim().toLowerCase()),
  );
  return (
    <div className="space-y-4 text-sm leading-6 min-w-0 [overflow-wrap:anywhere]">
      <div className="rounded-xl bg-violet-50 p-4 text-indigo-950">
        <strong>
          {a.country} · {a.tax} · {a.role}
        </strong>

        {a.declared && (
          <p>
            报关名称 · {a.declared}
            {a.truncated && "（原始名称可能截断）"}
          </p>
        )}
        <p className="text-base mt-2 font-semibold">{statement(a)}</p>
        {a.latest ? (
          <p>
            最近申报 {a.latest} · {lines.length} 条商品明细
          </p>
        ) : (
          <p>当前档案未覆盖逐票记录，不能据此判断企业没有进口。</p>
        )}
      </div>
      {!nested && <Decision profile={a} />}
      <Evidence profile={a} />
      {history.length > 0 && (
        <section>
          <h3 className="font-semibold">WYD 历史资料 · {history.length} 条</h3>
          {[...history].reverse().map((h) => (
            <details key={h.file + h.row} className="border-b py-2">
              <summary className="cursor-pointer">
                <strong>
                  {h.grade} 级 · {h.score} 分 ·
                </strong>
                {h.note}
              </summary>
              <p>
                {h.name} · {h.product}
              </p>
              <p>跟进提示 · {h.risk}</p>
              <p className="text-xs text-muted-foreground mt-1">
                {h.file} · Customers 第 {h.row} 行<br />
                <SourceLink url={h.source} title={h.source} />
              </p>
            </details>
          ))}
        </section>
      )}
      {lines.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-semibold">
            秘鲁 SUNAT · HS {a.trace?.hs ?? "3304300000"}
          </h3>
          <p className="text-muted-foreground text-xs leading-5">
            {a.trace?.period ?? "2026-09-28 至 11-08"}
            ，按申报编号日期统计。同一票多行只计一次。原产国不代表供应商所在地，商品以原文为准。
          </p>
          {!a.trace && (
            <div>
              <SourceLink url={sunatIndex} title="SUNAT 官方目录" /> ·
              旧周报可能已下架
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="search"
              aria-label="筛选商品明细"
              placeholder="中文品类、原文、日期或编号"
              className="rounded-lg border p-2 flex-1 min-w-0"
              value={keyword}
              onChange={(e) => {
                search(e.target.value);
                show(12);
              }}
            />
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={china}
                onChange={(e) => {
                  filter(e.target.checked);
                  show(12);
                }}
              />
              仅中国原产
            </label>
          </div>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={originals}
              onChange={(e) => setOriginals(e.target.checked)}
            />
            同时显示原文
          </label>
          <p className="text-xs text-muted-foreground">
            中文为商品关键词摘要，品牌、规格及条款请以原文为准。未识别的描述保留原文。
          </p>
          <p>
            {bills(results)} 票 · {results.length} 条明细
          </p>
          {results.slice(0, limit).map((x) => (
            <article key={x.key} className="rounded-lg border p-3">
              <strong>
                {x.date} ·
                {x.origin === "CN" ? "中国 CN" : x.origin || "原产国未列明"}
              </strong>
              {zhSummary(x.description) && (
                <p className="font-medium text-indigo-800">
                  {zhSummary(x.description)}
                </p>
              )}
              {originals || !zhSummary(x.description) ? (
                <p>{x.description}</p>
              ) : (
                <details>
                  <summary>查看原文</summary>
                  {x.description}
                </details>
              )}
              <p className="text-muted-foreground text-xs">
                申报编号及行号 {x.key} ·{" "}
                <SourceLink url={sunatFile(x.file)} title={x.file} /> · 第{" "}
                {x.row} 条
              </p>
            </article>
          ))}
          {results.length > limit && (
            <Button variant="outline" onClick={() => show(limit + 12)}>
              显示更多明细
            </Button>
          )}
        </section>
      )}
    </div>
  );
}
