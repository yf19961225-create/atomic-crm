import { useState, useContext } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw, Mail, MessageCircle } from "lucide-react";
import {
  searchLabels,
  roleLabel,
  type Contacts,
  type Lead,
} from "../../../../../shared/contactEvidence";
import type { Profile } from "./archive";
import { LookupScope, contactOptions } from "./contactQueries";
import { SourceLink } from "./TradeSearch";

function Candidate({ person: p, cached }: { person: Lead; cached: boolean }) {
  return (
    <article className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <strong className="text-base">{p.name}</strong>
        <span className="text-xs font-medium text-indigo-700">
          {cached
            ? "历史线索"
            : p.second
              ? "两处来源 · 任职匹配"
              : "单一来源 · 待核实"}
        </span>
      </div>
      <p>
        {roleLabel(p.title)} · {p.title}
      </p>
      <dl className="grid grid-cols-1 sm:grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
        <dt className="inline-flex items-center gap-1.5 text-muted-foreground">
          <Mail size={14} />
          工作邮箱
        </dt>
        <dd className="select-all [overflow-wrap:anywhere] mb-1 sm:mb-0">
          {p.email || "未核实"}
        </dd>
        <dt className="inline-flex items-center gap-1.5 text-muted-foreground">
          <MessageCircle size={14} />
          本人 WhatsApp
        </dt>
        <dd className="select-all">{p.whatsapp || "未核实"}</dd>
      </dl>
      <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-xs text-muted-foreground">
        <SourceLink
          url={p.url}
          title={
            p.email || p.whatsapp ? "任职与联系方式来源" : "姓名与职位来源"
          }
        />
        {p.second && <SourceLink url={p.second} title="任职佐证" />}
        <span>{p.observed.slice(0, 10)} 核对</span>
        {p.checked && p.checked.slice(0, 10) !== p.observed.slice(0, 10) && (
          <span>佐证核对于 {p.checked.slice(0, 10)}</span>
        )}
      </div>
    </article>
  );
}
export function ContactResults({
  profile,
  report,
}: {
  profile: Profile;
  report?: Contacts;
}) {
  const [deep, setDeep] = useState(false);
  const [consent, setConsent] = useState(false);
  const scope = useContext(LookupScope);
  const result = useQuery({
    ...contactOptions(scope, profile, deep, consent),
    enabled:
      !report &&
      (import.meta.env.VITE_DEPLOYMENT_ENV === "production" ||
        import.meta.env.VITE_DEPLOYMENT_ENV === "preview"),
  });
  const d = report ?? result.data;
  if (
    import.meta.env.VITE_DEPLOYMENT_ENV !== "production" &&
    import.meta.env.VITE_DEPLOYMENT_ENV !== "preview"
  )
    return null;
  const routes = d?.sites.some(
    (x) =>
      !/^https:\/\/(?:www\.datosperu\.org|api\.uktradeinfo\.com|find-and-update\.company-information\.service\.gov\.uk)\//.test(
        x,
      ),
  );
  return (
    <div className="space-y-3 mt-2" aria-live="polite">
      {!report && (
        <div className="space-y-2">
          <div className="inline-flex rounded-lg bg-slate-100 p-1 gap-1">
            {[false, true].map((x) => (
              <button
                type="button"
                key={String(x)}
                aria-pressed={x === deep}
                onClick={() => setDeep(x)}
                className={
                  "rounded-md px-3 py-1.5 text-sm font-medium " +
                  (deep === x
                    ? "bg-white text-indigo-700 shadow-sm"
                    : "text-slate-600")
                }
              >
                {x ? "深度查询" : "普通查询"}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {deep
              ? "扩查采购岗位、官网及公开网页 · 仅免费来源"
              : "自动核对登记资料与官网。深查会用企业公开名称检索更多来源。"}
          </p>
        </div>
      )}
      {!report && result.isFetching ? (
        <p className="text-sm text-indigo-700">正在核对公开联系人与来源…</p>
      ) : !report && result.isError ? (
        <p className="text-amber-800">
          联系人查询暂时不可用，已有资料不受影响。
        </p>
      ) : null}
      {d && (
        <>
          {d.people.length > 0 && (
            <>
              <Candidate
                person={d.people[0]}
                cached={d.people[0].observed !== d.at}
              />
              {d.people.length > 1 && (
                <details className="space-y-2">
                  <summary className="cursor-pointer text-sm text-indigo-700">
                    其他关键联系人（{d.people.length - 1}）
                  </summary>
                  {d.people.slice(1).map((p) => (
                    <Candidate
                      key={p.name}
                      person={p}
                      cached={p.observed !== d.at}
                    />
                  ))}
                </details>
              )}
              <p className="text-xs text-muted-foreground">
                采购决定权待确认。未核实的邮箱和号码不会自动填入档案。
              </p>
            </>
          )}
          {!d.people.length &&
            !profile.person &&
            !profile.clue &&
            d.sites.length > 0 && (
              <p className="text-muted-foreground">
                已查页面未核实到具名负责人或本人联系方式。
              </p>
            )}
          {d.caution && (
            <div className="rounded-lg p-3 text-xs bg-amber-50 text-amber-900">
              {d.caution}
              {d.uncertain?.map((x) => (
                <div key={x.value}>
                  <SourceLink url={x.url} title="查看未匹配的官网来源" />
                </div>
              ))}
            </div>
          )}
          {routes && !d.caution && (
            <div className="border-t pt-2 space-y-1">
              <strong className="text-sm">企业公开渠道</strong>
              <p className="text-xs text-muted-foreground">
                以下信息未绑定到个人。
              </p>
              {d.whatsapp.length ? (
                d.whatsapp.map((x) => (
                  <p key={x.value}>
                    WhatsApp <span className="select-all">{x.value}</span>{" "}
                    <SourceLink title="官网来源" url={x.url} />
                  </p>
                ))
              ) : (
                <p>WhatsApp 未查到明确标注</p>
              )}
              {d.backup?.length ? (
                d.backup.map((x) => (
                  <p key={x.value}>
                    公司公共邮箱（备用）{" "}
                    <span className="select-all">{x.value}</span>{" "}
                    <SourceLink title="官网来源" url={x.url} />
                  </p>
                ))
              ) : d.backup ? (
                <p>未查到可核对的公司公共邮箱。</p>
              ) : (
                !report && (
                  <button
                    type="button"
                    onClick={() => setConsent(true)}
                    className="py-1 text-sm font-medium text-indigo-700"
                  >
                    另查公司公共邮箱（备用）
                  </button>
                )
              )}
            </div>
          )}
          {d.links?.length ? (
            <div className="space-y-1 border-t pt-2">
              <strong className="text-sm">官网相关入口</strong>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                {d.links.map((x) => (
                  <SourceLink key={x.url} title={x.label} url={x.url} />
                ))}
              </div>
            </div>
          ) : null}
          {d.searchStatus && (
            <p className="text-xs leading-5 text-amber-800">
              {searchLabels[d.searchStatus]}
            </p>
          )}
          {d.leads?.length ? (
            <div className="rounded-lg bg-slate-50 p-3 space-y-2 text-xs">
              <strong>公开线索 · 待核实</strong>
              {d.leads.map((x) => (
                <p key={x.url}>
                  <SourceLink
                    title={x.label + " · " + new URL(x.url).hostname}
                    url={x.url}
                  />
                </p>
              ))}
            </div>
          ) : null}
          {d.notice && (
            <p className="text-xs text-muted-foreground">{d.notice}</p>
          )}
          {d.failed > 0 && (
            <p className="text-amber-800 text-xs">
              {d.failed} 个来源暂时无法读取，结果可能不全。
            </p>
          )}
        </>
      )}
      <div className="flex items-start justify-between gap-2 text-xs text-muted-foreground">
        {d && d.sites.length > 0 && (
          <details className="min-w-0">
            <summary className="cursor-pointer py-1">
              本次查阅的网页（{d.sites.length}）
            </summary>
            {d.sites.map((url) => (
              <p className="my-2" key={url}>
                <SourceLink url={url} title={url} />
              </p>
            ))}
          </details>
        )}
        {!report &&
        !result.isFetching &&
        (result.isError || d?.failed || d?.sites.length || deep) ? (
          <button
            type="button"
            className="ml-auto inline-flex shrink-0 gap-1 items-center text-indigo-700 py-1"
            onClick={() => void result.refetch()}
          >
            <RefreshCw size={12} />
            重新核对
          </button>
        ) : null}
      </div>
    </div>
  );
}
