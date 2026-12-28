import { ContactResults } from "./ContactResults";
import { SourceLink } from "./TradeSearch";
import type { Profile } from "./archive";
import { zhSummary } from "./bilingual";
export function Decision({ profile: a }: { profile: Profile }) {
  const p = a.person,
    f = a.finding;
  return (
    <section className="space-y-3">
      <div className="rounded-xl border p-4 space-y-1">
        <h3 className="font-semibold flex items-center justify-between gap-2">
          决策人 / 关键联系人
          <span className="font-normal text-xs text-muted-foreground">
            {p ? "WYD 历史核验" : "公开资料"}
          </span>
        </h3>
        {p && (
          <>
            <strong className="text-base block">{p.name}</strong>
            <p>
              {p.title.includes("Gerente General") ? "总经理 · " : ""}
              {p.title}
            </p>
            <p>{p.role}</p>
            <p className="text-xs leading-5 text-muted-foreground">
              {p.note} 采购决策权限待确认。
            </p>
            <p>
              <SourceLink title="查看人员证据" url={p.url} /> · {p.date}
            </p>
          </>
        )}
        {a.clue && !p && (
          <details className="rounded-lg p-2 text-amber-950">
            <summary className="cursor-pointer">待核实线索</summary>
            <p>{a.clue.label}</p>
            <SourceLink title="查看线索来源" url={a.clue.url} />
          </details>
        )}
        <ContactResults key={a.id} profile={a} />
        {a.website && (
          <SourceLink
            url={a.website}
            title={
              f?.kind === "map"
                ? "地图所列网站（待核实）"
                : /linktr.ee|econexia.com/.test(a.website)
                  ? "档案所列网页（待核实）"
                  : "企业网站"
            }
          />
        )}
      </div>
      {f && (
        <div className="rounded-xl bg-slate-50 p-4">
          <strong>
            {f.label} · {f.period}
          </strong>
          {f.kind === "web" && (
            <p>{zhSummary(f.detail) || "官网内容请按原文核对"}</p>
          )}
          <p>{f.detail}</p>
          <SourceLink
            url={f.url}
            title={
              f.kind === "map"
                ? "查看地图位置"
                : f.kind === "web"
                  ? "查看命中网页"
                  : "查看官方原表"
            }
          />{" "}
          · {new Date(f.observed).toLocaleString("zh-CN")}
          {f.kind === "map" && (
            <p>
              <SourceLink
                url="https://www.openstreetmap.org/copyright"
                title="© OpenStreetMap contributors"
              />
            </p>
          )}
        </div>
      )}
    </section>
  );
}
