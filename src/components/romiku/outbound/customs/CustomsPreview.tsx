import { Link, useNavigate } from "react-router";
import { customsChoice, lookup } from "../intel/follow";
import { useFollow } from "../intel/useFollow";
import { useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  Clock3,
  Factory,
  ListChecks,
  MapPin,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  blank,
  buyers,
  countries,
  existing,
  matches,
  products,
  records,
  sellers,
  summarize,
  volume,
  type Company,
  type Query,
  type Shipment,
  type Side,
} from "./trade";
import "./customs.css";

type View = Side | "records";
const tabs = { buyer: "进口商", seller: "供应商", records: "贸易记录" };
const number = (n: number) => n.toLocaleString("en-US");
const badge: Record<string, string> = {
  MX: "🇲🇽",
  US: "🇺🇸",
  BR: "🇧🇷",
  CN: "🇨🇳",
  ES: "🇪🇸",
  RU: "🇷🇺",
  KR: "🇰🇷",
  AE: "🇦🇪",
  VN: "🇻🇳",
};
function Identity({ company: c }: { company: Company }) {
  return (
    <span className="ct-identity">
      <span className={"ct-monogram ct-tone" + (c.id % 5)}>
        {c.side === "buyer" ? (
          c.name
            .split(" ")
            .slice(0, 2)
            .map((n) => n[0])
            .join("")
        ) : (
          <Factory size={19} />
        )}
      </span>
      <span>
        <b>{c.name}</b>
        <small>
          <span aria-hidden>{badge[c.code]}</span>
          {c.country} · {c.city}
        </small>
      </span>
    </span>
  );
}
function period(months: number, end = 12) {
  if (months === 12) return "全年";
  return months === 1 ? end + " 月" : end - months + 1 + "–" + end + " 月";
}
const calendar = Array.from({ length: 12 }, (_, i) => i + 1);
function Trend({ c, query }: { c: Company; query: Query }) {
  const { months, endMonth = 12 } = query;
  const buckets = Array.from(
    { length: months },
    (_, i) =>
      c.items.filter(
        (r) => Number(r.date.slice(5, 7)) === endMonth + 1 - months + i,
      ).length,
  );
  const peak = Math.max(...buckets);
  return (
    <span className="ct-trend" aria-label="每月交易笔数">
      {buckets.map((count, index) => (
        <i
          key={index}
          title={
            String(endMonth + 1 - months + index) + " 月 · " + count + " 笔"
          }
          style={{ height: 3 + (count * 23) / peak, opacity: count ? 1 : 0.16 }}
        />
      ))}
    </span>
  );
}
function Add({
  id,
  saved,
  onPick,
}: {
  id: number;
  saved: ReturnType<typeof lookup>[];
  onPick: (id: number) => void;
}) {
  const match = saved[id];
  if (match.blocked)
    return (
      <span className="ct-tag" title={match.blocked}>
        {existing.has(id) ? "模拟已成交" : match.blocked}
      </span>
    );
  if (match.id)
    return (
      <Link
        className="ct-tag ct-done"
        to={"/outbound-development?record=" + match.id}
      >
        <Check size={14} />
        已加入跟进
      </Link>
    );
  return (
    <button className="ct-add" onClick={() => onPick(id)}>
      <Plus size={15} />
      加入跟进
    </button>
  );
}

function Shipments({
  rows,
  open,
}: {
  rows: Shipment[];
  open: (side: Side, id: number) => void;
}) {
  return (
    <div className="ct-records">
      {rows.map((r) => (
        <div className="ct-record" key={r.id}>
          <span>
            {r.date}
            <small>{r.id}</small>
          </span>
          <button onClick={() => open("seller", r.seller)}>
            {sellers[r.seller][0]}
            <small>{sellers[r.seller][1]}</small>
          </button>
          <ArrowRight size={15} />
          <button onClick={() => open("buyer", r.buyer)}>
            {buyers[r.buyer][0]}
            <small>{buyers[r.buyer][1]}</small>
          </button>
          <span>
            {products[r.product].name}
            <small>HS {products[r.product].code}</small>
          </span>
          <b>{number(r.units)} 件</b>
        </div>
      ))}
    </div>
  );
}
function Profile({
  company: c,
  trace,
  saved,
  onPick,
}: {
  company: Company;
  trace: (c: Company, v: View) => void;
  saved: ReturnType<typeof lookup>[];
  onPick: (id: number) => void;
}) {
  const [report, show] = useState(false);
  const buying = c.side === "buyer";
  const other = buying ? "seller" : "buyer";
  const partners = summarize(c.items, other);
  const top = partners[0];
  const china = volume(c.items.filter((r) => sellers[r.seller][1] === "中国"));
  return (
    <>
      <SheetTitle>{tabs[c.side]}详情</SheetTitle>
      <SheetDescription>当前查询范围内的模拟记录</SheetDescription>
      <Identity company={c} />
      <div className="ct-summary">
        <span>
          交易笔数<b>{c.count} 笔</b>
        </span>
        <span>
          累计数量<b>{number(c.units)} 件</b>
        </span>
        <span>
          最近交易<b>{c.last}</b>
        </span>
      </div>
      {buying && (
        <div className="ct-actions">
          <button
            className="ct-report"
            aria-expanded={report}
            onClick={() => show(!report)}
          >
            <Sparkles size={16} />
            {report ? "收起背调" : "模拟 AI 背调"}
          </button>
          <Add id={c.id} saved={saved} onPick={onPick} />
        </div>
      )}
      {buying && existing.has(c.id) && (
        <div className="ct-warning">
          <ShieldCheck size={16} />
          {existing.get(c.id)}，已拦截重复加入。
        </div>
      )}
      {report && (
        <div className="ct-analysis">
          <strong>模拟背调摘要</strong>
          <p>
            主要采购{c.mix[0].name}，占采购件数的{" "}
            {Math.round((100 * c.mix[0].units) / c.units)}%。从中国采购{" "}
            {number(china)} 件。交易最频繁的供应商为{top.name}，共 {top.count}{" "}
            笔。
          </p>
          <p>建议先核实{c.mix[0].name}的采购周期、适用规格和目标价。</p>
          <small>仅按样例统计，未核验企业资质、采购意向或联系人。</small>
        </div>
      )}
      <h3>产品分布</h3>
      {c.mix.map((p) => (
        <div className="ct-mix" key={p.code}>
          <span>{p.name}</span>
          <span>
            <i style={{ width: (100 * p.units) / c.units + "%" }} />
          </span>
          <b>{number(p.units)} 件</b>
        </div>
      ))}
      <button className="ct-jump" onClick={() => trace(c, other)}>
        <span>
          {buying ? "采购来源" : "出口买家"} · {partners.length} 家
        </span>
        查看{tabs[other]}
        <ArrowRight size={16} />
      </button>
      {partners.slice(0, 3).map((p) => (
        <div className="ct-mini" key={p.id}>
          <span>
            {p.name}
            <small>{p.country}</small>
          </span>
          <b>
            {p.count} 笔 · {number(p.units)} 件
          </b>
        </div>
      ))}
      <button className="ct-jump" onClick={() => trace(c, "records")}>
        <span>最近交易</span>全部 {c.count} 笔<ArrowRight size={16} />
      </button>
      {c.items.slice(0, 3).map((r) => (
        <div className="ct-mini" key={r.id}>
          <span>
            {r.date}
            <small>
              {products[r.product].name} · HS {products[r.product].code}
            </small>
          </span>
          <b>{number(r.units)} 件</b>
        </div>
      ))}
    </>
  );
}

export default function CustomsPreview({ switcher }: { switcher: ReactNode }) {
  const [query, apply] = useState(blank);
  const [draft, edit] = useState(blank);
  const end = draft.endMonth ?? 12,
    start = end - draft.months + 1;
  const [view, tab] = useState<View>("buyer");
  const [sort, order] = useState("count");
  const go = useNavigate();
  const follow = useFollow();
  const saved = buyers.map((_, id) =>
    lookup(customsChoice(id).lead, follow.db),
  );
  const joined = saved.flatMap((m, id) => (m.id ? [id] : []));
  const [focus, setFocus] = useState<Company | "saved" | null>(null);
  const [confirm, setConfirm] = useState<number | null>(null);
  function choose(id: number | null) {
    if (!follow.busy) {
      follow.clear();
      setConfirm(id);
    }
  }
  const [limit, more] = useState(12);
  const [trail, navigate] = useState<{ query: Query; view: View }[]>([]);
  const rows = matches(query);
  const groups = {
    buyer: summarize(rows, "buyer", sort),
    seller: summarize(rows, "seller", sort),
  };
  const total = volume(rows);
  const origin = trail.at(-1);
  function change(v: View) {
    tab(v);
    more(12);
  }
  function search(q: Query, v: View = "buyer") {
    apply(q);
    edit(q);
    change(v);
    navigate([]);
    setFocus(null);
  }
  function trace(c: Company, v: View) {
    navigate([...trail, { query, view }]);
    apply({ ...query, [c.side]: c.id });
    change(v);
    setFocus(null);
    window.scrollTo(0, 0);
  }
  function back() {
    if (origin) {
      apply(origin.query);
      change(origin.view);
      navigate(trail.slice(0, -1));
    }
  }
  function open(side: Side, id: number) {
    const found = groups[side].find((c) => c.id === id);
    if (found) setFocus(found);
  }
  return (
    <section className="ds-page ct-view">
      <div className="ds-page-heading ct-heading">
        <h1>外贸开发</h1>
        {switcher}
        <Button variant="outline" onClick={() => setFocus("saved")}>
          <ListChecks />
          已加入跟进 {joined.length}
        </Button>
      </div>
      <div className="ct-searchbox">
        <div className="ct-hero">
          <h2>
            海关数据 <span>独立演示</span>
          </h2>
          <p>查询进口商，追踪供应商的海外买家</p>
          <small>虚构贸易记录及 HS 编码</small>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            search({ ...draft, keyword: draft.keyword.trim() }, view);
          }}
        >
          <label className="ct-key">
            产品、HS 编码或公司名称
            <input
              type="search"
              placeholder="例如 美甲灯、000101、璟湾"
              maxLength={90}
              value={draft.keyword}
              onChange={(e) => edit({ ...draft, keyword: e.target.value })}
            />
          </label>
          <label>
            进口市场
            <select
              value={draft.country}
              onChange={(e) => edit({ ...draft, country: e.target.value })}
            >
              <option value="">全部国家</option>
              {countries.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            交易时间（2026）
            <select
              value={draft.endMonth === undefined ? draft.months : "custom"}
              onChange={(e) =>
                edit(
                  e.target.value === "custom"
                    ? { ...draft, endMonth: 12 }
                    : {
                        ...draft,
                        months: Number(e.target.value),
                        endMonth: undefined,
                      },
                )
              }
            >
              {[12, 6, 3, 1].map((n) => (
                <option value={n} key={n}>
                  {period(n)}
                </option>
              ))}
              <option value="custom">自定义</option>
            </select>
          </label>
          {draft.endMonth !== undefined && (
            <div className="ct-dates">
              <label>
                起始月
                <select
                  value={start}
                  onChange={(e) => {
                    const first = Number(e.target.value),
                      last = Math.max(first, end);
                    edit({
                      ...draft,
                      endMonth: last,
                      months: last - first + 1,
                    });
                  }}
                >
                  {calendar.map((m) => (
                    <option value={m} key={m}>
                      {m} 月
                    </option>
                  ))}
                </select>
              </label>
              <label>
                结束月
                <select
                  value={end}
                  onChange={(e) =>
                    edit({
                      ...draft,
                      endMonth: Number(e.target.value),
                      months: Number(e.target.value) - start + 1,
                    })
                  }
                >
                  {calendar
                    .filter((m) => m >= start)
                    .map((m) => (
                      <option value={m} key={m}>
                        {m} 月
                      </option>
                    ))}
                </select>
              </label>
            </div>
          )}
          <Button type="submit">
            <Search />
            查询
          </Button>
        </form>
        <div className="ct-examples">
          <span>快捷查询</span>
          {products.map((p) => (
            <button
              key={p.code}
              title={"演示编码 " + p.code}
              aria-pressed={query.keyword === p.name}
              onClick={() => search({ ...draft, keyword: p.name }, view)}
            >
              {p.name}
            </button>
          ))}
          <button
            className="ct-reset"
            onClick={() => {
              search(blank);
              order("count");
            }}
          >
            重置
          </button>
        </div>
      </div>
      {follow.error && (
        <p role="alert">
          未能核对客户库，已暂停加入。
          <Button onClick={follow.reload}>重试</Button>
        </p>
      )}
      <section className="ct-panel">
        <div className="ct-tools">
          <div className="ct-tabs">
            {(Object.keys(tabs) as View[]).map((v) => (
              <button
                key={v}
                aria-pressed={view === v}
                onClick={() => change(v)}
              >
                {tabs[v]}
                <span>{v === "records" ? rows.length : groups[v].length}</span>
              </button>
            ))}
          </div>
          {view !== "records" ? (
            <select
              aria-label="结果排序"
              value={sort}
              onChange={(e) => order(e.target.value)}
            >
              <option value="count">交易笔数最多</option>
              <option value="units">交易数量最多</option>
              <option value="recent">最近交易优先</option>
            </select>
          ) : (
            <span className="ct-clock">
              <Clock3 size={15} />
              最近交易优先
            </span>
          )}
        </div>
        <div className="ct-context" aria-live="polite">
          {origin && (
            <button onClick={back}>
              <ArrowLeft size={15} />
              返回上一级
            </button>
          )}
          <span>
            {[
              query.country || "全部市场",
              query.keyword,
              period(query.months, query.endMonth),
              query.seller !== undefined ? sellers[query.seller][0] : null,
              query.buyer !== undefined ? buyers[query.buyer][0] : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <b>
            {rows.length} 笔 · {number(total)} 件
          </b>
        </div>
        {!rows.length ? (
          <div className="ct-empty">
            <Search />
            没有匹配的模拟记录
            <p>试试美甲灯、000101 或璟湾，或放宽市场和时间条件。</p>
            <Button variant="outline" onClick={() => search(blank)}>
              查看全部样例
            </Button>
          </div>
        ) : view === "records" ? (
          <>
            <div className="ct-record ct-label">
              <span>交易日期</span>
              <span>供应商</span>
              <span />
              <span>进口商</span>
              <span>产品及演示编码</span>
              <span>交易数量</span>
            </div>
            <Shipments rows={rows.slice(0, limit)} open={open} />
            {rows.length > limit && (
              <button className="ct-more" onClick={() => more(limit + 12)}>
                加载更多 · 已显示 {limit} / {rows.length} 笔
              </button>
            )}
          </>
        ) : (
          <>
            <div className="ct-row ct-label">
              <span>{tabs[view]}名称</span>
              <span>主要产品</span>
              <span>交易笔数</span>
              <span>交易数量</span>
              <span>最近交易</span>
              <span>{view === "buyer" ? "供应商" : "买家"}</span>
              <span>操作</span>
            </div>
            {groups[view].map((c) => (
              <div className="ct-row" key={view + c.id}>
                <button className="ct-name" onClick={() => setFocus(c)}>
                  <Identity company={c} />
                  <ChevronRight size={17} />
                </button>
                <span className="ct-product">{c.mix[0].name}</span>
                <span className="ct-count">
                  <b>{c.count} 笔</b>
                  <Trend c={c} query={query} />
                </span>
                <span className="ct-num">{number(c.units)} 件</span>
                <span className="ct-date">{c.last}</span>
                <button
                  className="ct-partners"
                  onClick={() =>
                    trace(c, view === "buyer" ? "seller" : "buyer")
                  }
                >
                  <span>{view === "buyer" ? "供应商" : "买家"}</span>
                  {c.partners} 家<ArrowUpRight size={14} />
                </button>
                <div className="ct-operation">
                  {view === "buyer" ? (
                    <Add id={c.id} saved={saved} onPick={choose} />
                  ) : (
                    <button className="ct-add" onClick={() => setFocus(c)}>
                      供应商详情
                    </button>
                  )}
                </div>
              </div>
            ))}
          </>
        )}
      </section>
      <p className="ct-foot">
        <ShieldCheck size={16} />
        海关数据为模拟样例。仅确认加入的公司会保存到预览版客户库。
      </p>
      <Sheet
        open={focus !== null}
        onOpenChange={(v) => {
          if (!v) setFocus(null);
        }}
      >
        <SheetContent className="ct-drawer">
          {focus === "saved" ? (
            <>
              <SheetTitle>已加入跟进 · {joined.length} 家</SheetTitle>
              <SheetDescription>
                已加入预览版客户库，点击公司可直接打开跟进档案。
              </SheetDescription>
              {!joined.length && (
                <p>在进口商列表点击「加入跟进」，确认后即可在这里查看。</p>
              )}
              {joined.map((id) => (
                <button
                  key={id}
                  className="ct-saved"
                  onClick={() => {
                    go("/outbound-development?record=" + saved[id].id);
                    window.scrollTo(0, 0);
                  }}
                >
                  <Identity
                    company={
                      summarize(
                        records.filter((r) => r.buyer === id),
                        "buyer",
                      )[0]
                    }
                  />
                  <ChevronRight size={18} />
                </button>
              ))}
            </>
          ) : (
            focus && (
              <Profile
                company={focus}
                trace={trace}
                saved={saved}
                onPick={choose}
              />
            )
          )}
        </SheetContent>
      </Sheet>
      <Dialog
        open={confirm !== null}
        onOpenChange={(v) => {
          if (!v) choose(null);
        }}
      >
        <DialogContent className="ct-modal">
          <DialogTitle>确认加入跟进？</DialogTitle>
          <DialogDescription>
            将模拟公司保存至预览版客户库，进入跟进看板「未联系」。不创建正式客户，不发送消息。
          </DialogDescription>
          {confirm !== null && (
            <div className="ct-confirm">
              <b>{buyers[confirm][0]}</b>
              <span>
                <MapPin size={15} />
                {buyers[confirm][1]} · {buyers[confirm][2]}
              </span>
              <small>来源 · 海关数据（模拟）</small>
            </div>
          )}
          <div className="ct-actions">
            <Button
              variant="outline"
              disabled={follow.busy}
              onClick={() => choose(null)}
            >
              取消
            </Button>
            {follow.failure && <p role="alert">{follow.failure}</p>}
            <Button
              disabled={follow.disabled || confirm === null}
              onClick={async () => {
                if (
                  confirm !== null &&
                  (await follow.add([customsChoice(confirm)]))
                ) {
                  setConfirm(null);
                  setFocus("saved");
                }
              }}
            >
              {follow.busy ? "保存中…" : "确认加入跟进"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
