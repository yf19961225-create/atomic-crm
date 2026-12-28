import { type Research, sources } from "../../../../../shared/publicResearch";
import { SourceLink } from "./TradeSearch";
import { zhSummary } from "./bilingual";
import { prepareDiscovery } from "./discovery";
import { ApolloPanel } from "./ApolloPanel";
import { ContactBatch } from "./ContactBatch";
import { LookupScope } from "./contactQueries";
import { useMemo } from "react";
import { TradeLinks, TradeSearch } from "./TradeSearch";
import type { LiveResult } from "./liveTrade";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { History, Plus, Search, ShieldCheck, Ship, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { lookup } from "./follow";
import { useFollow } from "./useFollow";
import { useArchive } from "./loadArchive";
import { ArchiveDetail } from "./ArchiveDetail";
import { channelResults, linkedSources, choice, type Buyer } from "./archive";
import "../wyd/wyd.css";
import "./archive.css";

const aiScopes = ["全部", "有逐票明细", "含中国原产", "仅历史摘要"];
const customsScopes = [
  "全部",
  "含中国原产",
  "有 WYD 资料",
  "仅海关数据",
  "未评级",
];
type Task = { country: string; text: string; scope: string; grade: string };
const initial = { country: "", text: "", scope: "全部", grade: "" };
function matches(b: Buyer, t: Task) {
  const a = b.summary;
  return (
    (!t.country || a.country === t.country) &&
    (!t.grade || a.grade === t.grade) &&
    t.text
      .toLowerCase()
      .trim()
      .split(/\s+/)
      .every((s) => b.search.includes(s)) &&
    (t.scope === "全部" ||
      (t.scope === "有逐票明细" && a.count > 0) ||
      (t.scope === "含中国原产" && a.china > 0) ||
      (t.scope === "仅历史摘要" && !a.count) ||
      (t.scope === "有 WYD 资料" && b.history.length > 0) ||
      (t.scope === "有关键联系人" && !!a.person) ||
      (t.scope === "有网站" && !!a.website) ||
      (t.scope === "有人员线索" && !!a.clue) ||
      (t.scope === "未评级" && !a.grade) ||
      (t.scope === "仅海关数据" && !b.history.length))
  );
}
function Criteria({
  value: v,
  set,
  countries,
  customs = false,
  live,
  research,
}: {
  research?: Research;
  live?: LiveResult;
  customs?: boolean;
  value: Task;
  set: (v: Task) => void;
  countries: string[];
}) {
  const scopes = research
    ? ["全部", "有 WYD 资料", "有网站"]
    : live
      ? live.co
        ? ["全部", "未评级", "有 WYD 资料"]
        : customsScopes
      : customs
        ? customsScopes
        : aiScopes;
  return (
    <div className="wy-filter wa-controls">
      <label>
        <Search size={16} />
        <input
          type="search"
          aria-label="搜索档案"
          placeholder={
            customs ? "进口商、税号、产品或 HS" : "公司、税号、产品或品牌"
          }
          value={v.text}
          onChange={(e) => set({ ...v, text: e.target.value })}
        />
      </label>
      <select
        value={v.country}
        aria-label="市场"
        onChange={(e) => set({ ...v, country: e.target.value })}
      >
        <option value="">全部市场</option>
        {countries.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </select>
      <select
        value={v.grade}
        aria-label="价值等级"
        onChange={(e) => set({ ...v, grade: e.target.value })}
      >
        <option value="">全部等级</option>
        {["A", "B", "C", "D"].map((c) => (
          <option value={c} key={c}>
            {c} 级
          </option>
        ))}
      </select>
      <select
        aria-label="证据筛选"
        value={v.scope}
        onChange={(e) => set({ ...v, scope: e.target.value })}
      >
        {[...scopes, "有关键联系人", "有人员线索"].map((s) => (
          <option key={s} value={s}>
            {s === "全部" ? "全部资料" : s}
          </option>
        ))}
      </select>
    </div>
  );
}
type Props = { switcher: ReactNode; customs?: boolean };
export default function LiveProspects(props: Props) {
  const [scope] = useState(() => crypto.randomUUID());
  return (
    <LookupScope.Provider value={scope}>
      <ProspectPanel {...props} />
    </LookupScope.Provider>
  );
}
function ProspectPanel({ switcher, customs = false }: Props) {
  const archive = useArchive(),
    follow = useFollow();
  const [task, update] = useState<Task>(initial),
    [draft, edit] = useState(initial),
    [tasks, save] = useState<Task[]>([]);
  const [stage, change] = useState("待筛选"),
    [checked, select] = useState<string[]>([]),
    [pending, confirm] = useState<Buyer[]>([]),
    [detail, inspect] = useState<Buyer>(),
    [modal, open] = useState(""),
    [limit, show] = useState(15);
  const [live, setLive] = useState<LiveResult>();
  const [research, setResearch] = useState<Research>();
  const extra = useMemo(
    () =>
      research ? prepareDiscovery(research, archive.data ?? []) : undefined,
    [research, archive.data],
  );
  const apply = (value?: LiveResult, r?: Research) => {
    setResearch(r);
    setLive(value);
    reset(initial, "全部");
    confirm([]);
    inspect(undefined);
  };
  const data =
    extra ?? live?.results ?? channelResults(archive.data ?? [], customs);
  const shared = data.filter(linkedSources).length;
  const markets = [...new Set(data.map((b) => b.summary.country))];
  const origin = (b: Buyer) => choice(b, customs);
  const states = new Map(
    data.map((b) => [b.summary.id, lookup(origin(b).lead, follow.db)]),
  );
  const status = (b: Buyer) =>
    states.get(b.summary.id) ?? { blocked: "请重新核对资料" };
  const group = (b: Buyer) => {
    const state = status(b);
    return state.id ? "已加入跟进" : state.blocked ? "需核对" : "待筛选";
  };
  const filtered = data.filter((b) => matches(b, task));
  const stages = ["待筛选", "需核对", "已加入跟进", "全部"];
  const list = filtered.filter((b) => stage === "全部" || stage === group(b));
  const available = list.filter((b) => group(b) === "待筛选");
  const selected = available.filter((b) => checked.includes(b.summary.id));
  function reset(v: Task, next = stage) {
    update(v);
    select([]);
    show(15);
    change(next);
  }
  function ask(items: Buyer[]) {
    follow.clear();
    confirm(items);
    open("confirm");
  }
  const count = (f: (b: Buyer) => number) => data.reduce((n, b) => n + f(b), 0);
  const stats = research
    ? [
        [data.length, "匹配企业"],
        [data.filter((x) => x.summary.website).length, "网站线索"],
        [data.filter((x) => x.summary.person).length, "关键联系人"],
      ]
    : live
      ? [
          [data.length, customs ? "匹配企业" : "新候选"],
          [live.known, "已有档案"],
          ...(live.co
            ? []
            : [
                [count((b) => b.summary.count), "申报票数"],
                [count((b) => b.summary.china), "含中国原产"],
              ]),
        ]
      : customs
        ? [
            [data.length, "进口企业"],
            [count((b) => b.summary.count), "申报票数"],
            [count((b) => b.summary.china), "含中国原产"],
            [count((b) => b.lines.length), "商品明细"],
          ]
        : [
            [data.length, "候选企业"],
            [markets.length, "市场"],
            [count((b) => Number(b.summary.grade === "A")), "WYD A 级"],
            [shared, "有海关明细"],
          ];
  return (
    <section
      className="ds-page wy-page"
      data-channel={customs ? "customs" : "ai"}
    >
      <div className="ds-page-heading flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-4 items-center">
          <h1 className="text-3xl font-semibold">外贸开发</h1>
          {switcher}
        </div>
        {archive.data && (
          <div className="flex flex-wrap items-center gap-2">
            {live || research ? (
              <Button variant="outline" onClick={() => apply()}>
                返回已有档案
              </Button>
            ) : (
              !customs && (
                <>
                  <Button variant="outline" onClick={() => open("history")}>
                    <History />
                    任务记录
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      edit(task);
                      open("new");
                    }}
                  >
                    <Plus />
                    新建开发任务
                  </Button>
                </>
              )
            )}
            <TradeSearch
              customs={customs}
              archive={archive.data}
              apply={apply}
              discover={(r) => apply(undefined, r)}
            />
          </div>
        )}
      </div>
      {archive.isPending ? (
        <p role="status">正在读取 WYD 档案…</p>
      ) : archive.error ? (
        <p role="alert">
          {archive.error.message}{" "}
          <Button onClick={() => archive.refetch()}>重试</Button>
        </p>
      ) : (
        <>
          <div className="wy-hero">
            <div className="wy-kicker">
              {customs ? <Ship size={20} /> : <Target size={20} />}{" "}
              {research
                ? sources[research.kind]
                : live
                  ? live.co
                    ? "DIAN · 哥伦比亚"
                    : "SUNAT · 秘鲁"
                  : customs
                    ? "SUNAT 海关数据"
                    : "WYD 找客户"}
              <span>
                {research ? "公开查询" : live ? "最新公开期" : "本地档案"}
              </span>
            </div>
            <h2>
              {research
                ? research.title
                : live
                  ? customs
                    ? live.co
                      ? "企业主要进口商品"
                      : "进口申报明细"
                    : "按进口记录找客户"
                  : customs
                    ? "秘鲁 · 进口申报明细"
                    : "拉美四国 · 美甲行业"}
            </h2>
            <div className="wy-audience">
              {research
                ? "核对时间 · " +
                  new Date(research.time).toLocaleString("zh-CN")
                : live
                  ? "HS " + live.hs + " · " + live.period
                  : customs
                    ? "HS 3304300000 · 2026-09-28 至 11-08"
                    : "秘鲁、哥伦比亚、智利、厄瓜多尔"}
            </div>
            {research?.kind !== "mx" && (
              <div className="wy-stats">
                {stats.map(([n, title]) => (
                  <span key={title}>
                    <b>{n}</b>
                    {title}
                  </span>
                ))}
              </div>
            )}
          </div>
          {live && (
            <div className="mt-3 flex flex-wrap justify-between gap-2 text-sm text-muted-foreground">
              <TradeLinks co={live.co} file={live.file} />
              核对时间 · {new Date(live.fetchedAt).toLocaleString("zh-CN")}
            </div>
          )}
          <p className="wy-notice">
            <ShieldCheck size={17} />
            {research ? (
              <span>
                {research.note}{" "}
                {research.source && (
                  <SourceLink
                    url={research.source}
                    title={
                      research.kind === "map"
                        ? "© OpenStreetMap contributors"
                        : "官方来源"
                    }
                  />
                )}{" "}
                {research.kind !== "mx" && "确认加入跟进后才入库。"}
              </span>
            ) : live ? (
              <span>
                {!customs &&
                  "匹配 " +
                    live.total +
                    " 家，已排除 " +
                    live.known +
                    " 家已有档案。"}
                {live.co
                  ? "只列主要商品编码，未提供逐票日期、原产国或该品类金额。"
                  : "按申报编号去重，原产国以商品明细为准。"}{" "}
                未查到不代表从未进口。确认加入跟进后才入库。
              </span>
            ) : customs ? (
              `仅列出有逐票明细的进口商，其中 ${shared} 家已匹配 WYD 资料。同一票含多条商品只计一次。`
            ) : (
              "仅展示 WYD 报表中的候选企业。未匹配到海关明细也可跟进，确认后才加入开发客户库。"
            )}
          </p>
          {research?.kind !== "mx" && (
            <div className="wy-panel">
              <div className="wy-tools">
                <div className="wy-tabs">
                  {stages.map((s) => (
                    <button
                      key={s}
                      aria-pressed={stage === s}
                      onClick={() => reset(task, s)}
                    >
                      {s}
                      <span>
                        {s === "全部"
                          ? filtered.length
                          : follow.disabled
                            ? "–"
                            : filtered.filter((b) => group(b) === s).length}
                      </span>
                    </button>
                  ))}
                </div>
                <Criteria
                  value={task}
                  set={(v) => reset(v)}
                  countries={markets}
                  customs={customs}
                  live={live}
                  research={research}
                />
              </div>
              {follow.error ? (
                <p role="alert">
                  无法核对开发客户库，已暂停加入。
                  <Button onClick={follow.reload}>重试</Button>
                </p>
              ) : (
                <div className="wy-selectbar">
                  <label>
                    <input
                      type="checkbox"
                      disabled={follow.disabled || !available.length}
                      checked={
                        !!available.length &&
                        selected.length === available.length
                      }
                      onChange={(e) =>
                        select(
                          e.target.checked
                            ? available.map((x) => x.summary.id)
                            : [],
                        )
                      }
                    />
                    全选筛选结果
                  </label>
                  已选 {selected.length} 家
                  <ContactBatch selected={selected} />
                  <ApolloPanel selected={selected} />
                  <Button
                    disabled={follow.disabled || !selected.length}
                    onClick={() => ask(selected)}
                  >
                    加入跟进
                  </Button>
                </div>
              )}
              <div className="wa-row wa-head">
                <span>
                  {research
                    ? "公司 / 地区"
                    : customs
                      ? "进口商 / 税号"
                      : "公司 / 客户资料"}
                </span>
                <span>
                  {research
                    ? "来源摘要"
                    : live?.co
                      ? "匹配商品编码"
                      : customs
                        ? "最近申报商品 / 原产国"
                        : live
                          ? "匹配商品 / 编码"
                          : "主营产品 / WYD 评级"}
                </span>
                <span>
                  {research
                    ? "采购证据"
                    : live?.co
                      ? "证据类型"
                      : "申报 / 中国原产"}
                </span>
                <span>
                  {research ? "来源时间" : live?.co ? "统计期间" : "最近申报"}
                </span>
                <span>采购情报 / 决策人</span>
              </div>
              {list.slice(0, limit).map((b) => {
                const a = b.summary,
                  state = status(b),
                  chosen = selected.includes(b);
                return (
                  <article className="wa-row" key={a.id} data-chosen={chosen}>
                    <div className="wy-name">
                      <input
                        aria-label={"选择 " + a.name}
                        type="checkbox"
                        disabled={
                          follow.disabled || !!state.id || !!state.blocked
                        }
                        checked={chosen}
                        onChange={(e) =>
                          select(
                            e.target.checked
                              ? [...checked, a.id]
                              : checked.filter((id) => id !== a.id),
                          )
                        }
                      />
                      <span
                        className={
                          "wy-avatar tone-" + markets.indexOf(a.country)
                        }
                      >
                        {a.id.slice(0, 2)}
                      </span>
                      <button
                        onClick={() => {
                          inspect(b);
                          open("detail");
                        }}
                      >
                        {a.name}
                        <small>
                          {a.country} · {a.tax}
                        </small>
                        {a.clue && !a.person && <small>人员线索待核实</small>}
                        {a.person && (
                          <small className="text-indigo-700">
                            关键联系人 · {a.person.name}
                          </small>
                        )}
                        {(linkedSources(b) ||
                          (live?.co && b.history.length > 0)) && (
                          <span className="wa-match">
                            {customs ? "已匹配 WYD" : "已匹配海关"}
                          </span>
                        )}
                      </button>
                    </div>
                    {a.finding ? (
                      <div>
                        {a.finding.label}
                        <small className="line-clamp-2">
                          {a.finding.detail}
                        </small>
                      </div>
                    ) : live?.co ? (
                      <div>
                        HS {live.hs}
                        <small>{a.product}</small>
                      </div>
                    ) : customs ? (
                      <div>
                        <span
                          className="line-clamp-2"
                          title={b.lines[0].description}
                        >
                          {zhSummary(b.lines[0].description) ||
                            b.lines[0].description.split("|")[0].trim() ||
                            b.lines[0].description}
                        </span>
                        <small>
                          原产国{" "}
                          {b.lines[0].origin === "CN"
                            ? "中国 CN"
                            : b.lines[0].origin || "未列明"}
                        </small>
                      </div>
                    ) : (
                      <div>
                        {a.product || "品类待核实"}
                        <small>
                          {a.grade
                            ? "WYD " + a.grade + " 级 · " + a.score + " 分"
                            : live
                              ? "HS " + live.hs
                              : "未评级 · 品类待核实"}
                        </small>
                      </div>
                    )}
                    <div>
                      {a.finding ? (
                        <>
                          <strong>
                            {a.finding.kind === "ca"
                              ? "年度主要进口商"
                              : a.finding.kind === "gb"
                                ? "月度进口商"
                                : a.count
                                  ? "有历史申报"
                                  : "进口待核实"}
                          </strong>
                          <small>
                            {a.person ? "有关键联系人" : "决策人待核实"}
                          </small>
                        </>
                      ) : live?.co ? (
                        <>
                          <strong>企业累计</strong>
                          <small>DIAN · 第 {a.trace?.row} 行</small>
                        </>
                      ) : a.count ? (
                        <>
                          <strong>{a.count} 票</strong> / 中国 {a.china} 票
                          <small>{b.lines.length} 条商品明细</small>
                        </>
                      ) : (
                        <>
                          仅历史摘要<small>本期无逐票明细</small>
                        </>
                      )}
                    </div>
                    <div className={research || live?.co ? "wa-period" : ""}>
                      {a.finding?.period ??
                        (live?.co ? live.period : a.latest || "未覆盖")}
                    </div>
                    <div className="wa-actions">
                      <button
                        className="wy-link"
                        onClick={() => {
                          inspect(b);
                          open("detail");
                        }}
                      >
                        采购情报
                      </button>
                      {state.id ? (
                        <Link to={"/outbound-development?record=" + state.id}>
                          已加入跟进
                        </Link>
                      ) : state.blocked ? (
                        <small>{state.blocked}</small>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={follow.disabled}
                          onClick={() => ask([b])}
                        >
                          加入跟进
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })}
              {!list.length && (
                <p className="p-6 text-center">
                  {live && !data.length
                    ? live.total
                      ? "匹配企业都已有档案，可在海关数据中查看。"
                      : "本期没有匹配企业。"
                    : "当前筛选没有结果。"}
                  {data.length > 0 && (
                    <Button
                      variant="link"
                      onClick={() => reset(initial, "全部")}
                    >
                      清除本页筛选
                    </Button>
                  )}
                </p>
              )}
              {list.length > limit && (
                <div className="p-3 text-center">
                  <Button variant="outline" onClick={() => show(limit + 15)}>
                    显示更多企业
                  </Button>
                </div>
              )}
            </div>
          )}
        </>
      )}
      <Dialog
        open={!!modal}
        onOpenChange={(v) => {
          if (!v && !follow.busy) open("");
        }}
      >
        <DialogContent className="wa-dialog max-h-[85dvh] overflow-y-auto sm:max-w-2xl [overflow-wrap:anywhere]">
          <DialogTitle className="pr-6">
            {modal === "detail"
              ? detail?.summary.name
              : modal === "confirm"
                ? "加入跟进 · " + pending.length + " 家"
                : modal === "new"
                  ? "新建开发任务"
                  : "任务记录"}
          </DialogTitle>
          <DialogDescription>
            {modal === "confirm"
              ? "确认后将加入开发客户库和跟进看板，不会创建正式客户或发送消息。"
              : modal === "detail"
                ? live
                  ? "采购情报 · 最新公开期"
                  : research
                    ? "公司资料及来源"
                    : "采购情报 · 历史档案"
                : "只筛选本次已有资料，不发起外部查询。筛选记录保留到离开本页。"}
          </DialogDescription>
          {modal === "detail" && detail && (
            <>
              <ArchiveDetail buyer={detail} />
              {status(detail).id ? (
                <Link to={"/outbound-development?record=" + status(detail).id}>
                  查看开发客户库记录
                </Link>
              ) : (
                status(detail).blocked || (
                  <Button
                    disabled={follow.disabled}
                    onClick={() => ask([detail])}
                  >
                    加入跟进
                  </Button>
                )
              )}
            </>
          )}
          {modal === "new" && (
            <>
              <Criteria value={draft} set={edit} countries={markets} />
              <Button
                onClick={() => {
                  save([draft, ...tasks]);
                  reset(draft, "全部");
                  open("");
                }}
              >
                筛选已有档案 · {data.filter((b) => matches(b, draft)).length} 家
              </Button>
            </>
          )}
          {modal === "history" &&
            (!tasks.length ? (
              <p>本次还没有新建筛选任务。</p>
            ) : (
              tasks.map((t, n) => (
                <button
                  className="p-3 border rounded-xl text-left"
                  key={n}
                  onClick={() => {
                    reset(t, "全部");
                    open("");
                  }}
                >
                  {t.country || "全部市场"} · {t.text || "全部产品"} ·{" "}
                  {t.grade || "全部等级"} · {t.scope}
                </button>
              ))
            ))}
          {modal === "confirm" && (
            <>
              <ul>
                {pending.map((b) => (
                  <li key={b.summary.id}>
                    {b.summary.name} · {b.summary.tax}
                  </li>
                ))}
              </ul>
              {follow.failure && <p role="alert">{follow.failure}</p>}
              <div className="flex gap-3 justify-end">
                <Button
                  disabled={follow.busy}
                  variant="outline"
                  onClick={() => open("")}
                >
                  取消
                </Button>
                <Button
                  disabled={follow.disabled}
                  onClick={async () => {
                    if (await follow.add(pending.map(origin))) {
                      reset(task, "已加入跟进");
                      open("");
                    }
                  }}
                >
                  {follow.busy ? "正在保存…" : "确认加入跟进"}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
