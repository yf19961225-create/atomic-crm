import { useState, type ReactNode } from "react";
import {
  Check,
  ChevronRight,
  Ship,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
} from "lucide-react";
import { products, sellers, volume } from "../customs/trade";
import {
  filters,
  models,
  cutOff,
  type Filter,
  type Person,
  type Signal,
} from "./signal";
import "./intel.css";

const num = (x: number) => x.toLocaleString("en-US");
const pct = (n: number) => Math.round(100 * n) + "%";
export function TradeFilters({
  active,
  formal = false,
  onChange,
}: {
  active: Filter[];
  formal?: boolean;
  onChange: (filters: Filter[]) => void;
}) {
  return (
    <div className="bi-filters" aria-label="采购筛选">
      <span>
        <SlidersHorizontal size={14} />
        采购筛选
      </span>
      {filters
        .filter((label) => !formal || label !== "尚未联系")
        .map((label) => (
          <button
            type="button"
            key={label}
            aria-pressed={active.includes(label)}
            onClick={() =>
              onChange(
                active.includes(label)
                  ? active.filter((v) => v !== label)
                  : [...active, label],
              )
            }
          >
            {active.includes(label) && <Check size={13} />}
            {label}
          </button>
        ))}
      {!!active.length && (
        <button type="button" onClick={() => onChange([])}>
          清空筛选
        </button>
      )}
    </div>
  );
}
export function Head() {
  return (
    <div className="bi-line bi-head">
      <span>公司 / 客户资料</span>
      <span>相关进口产品</span>
      <span>全年进口 / 中国</span>
      <span>最近进口</span>
      <span>跟进建议</span>
      <span />
    </div>
  );
}
export function BuyerLine({
  person: p,
  signal: s,
  open,
  check,
  note,
}: {
  person: Person;
  signal: Signal;
  open: () => void;
  check?: ReactNode;
  note?: string;
}) {
  const initials = p.name
    .split(" ")
    .slice(0, 2)
    .map((v) => v[0])
    .join("");
  return (
    <div className="bi-line">
      <div className="bi-who">
        {check}
        <span className={"bi-icon tone" + p.grade}>{initials}</span>
        <button type="button" onClick={open}>
          <b>{p.name}</b>
          <small>
            {p.country} · {p.role} · {p.grade} 级
          </small>
          {note && <small>{note}</small>}
        </button>
      </div>
      {s ? (
        <>
          <span className="bi-products">
            <b>
              {s.related[0]?.name ?? "未匹配目标品类"}
              {s.related.length > 1 ? " 等 " + s.related.length + " 类" : ""}
            </b>
            <small>
              相关 {s.matched.length} 笔 · {num(volume(s.matched))} 件
            </small>
          </span>
          <span className="bi-count">
            <b>{s.buyer.count} 笔</b> / 中国 {s.china.length} 笔
          </span>
          <span className="bi-date">
            {s.buyer.last}
            <small>{s.days} 天前</small>
          </span>
          <span className="bi-rank" data-rank={s.priority}>
            {s.priority}
            <strong>{s.score}</strong>
          </span>
        </>
      ) : (
        <>
          <span className="bi-unknown">{p.missing} · 进口情况待核实</span>
          <span className="bi-rank">待核实</span>
        </>
      )}
      <button type="button" className="bi-open" onClick={open}>
        采购情报
        <ChevronRight size={14} />
      </button>
    </div>
  );
}
export function Intelligence({
  person: p,
  signal: s,
}: {
  person: Person;
  signal: Signal;
}) {
  const [mode, change] = useState("全部");
  if (!s)
    return (
      <div className="bi-pending">
        <Ship />
        <h3>{p.missing}</h3>
        <p>
          {p.missing === "数据源未覆盖"
            ? "演示数据源未覆盖该主体。"
            : "本期样例中未匹配到该企业的进口记录。"}{" "}
          暂不计算采购分，保留原客户等级。
        </p>
        <p>建议核对公司注册名、当地语言名称及关联进口主体。</p>
      </div>
    );
  const { buyer: b, china, monthly, matched, related } = s;
  const rows =
    mode === "全部" ? b.items : mode === "目标品类" ? matched : china;
  const peak = Math.max(...monthly);
  return (
    <div className="bi-detail">
      <div className="bi-decision">
        <div>
          <span>
            <TrendingUp size={18} />
            {s.priority}
          </span>
          <b>
            {s.score}
            <small> / 100</small>
          </b>
        </div>
        <p>
          {related.length
            ? "有 " +
              matched.length +
              " 笔相关进口，" +
              related[0].name +
              " 采购量最大。建议先确认规格和补货时间。"
            : "有进口记录，未匹配当前目标产品。建议先确认实际采购品类。"}
        </p>
      </div>
      <div className="bi-metrics">
        <span>
          全年进口<b>{b.count} 笔</b>
          {num(b.units)} 件
        </span>
        <span>
          从中国进口<b>{china.length} 笔</b>件数占{" "}
          {pct(volume(china) / b.units)}
        </span>
        <span>
          最近进口<b>{s.days} 天前</b>
          {b.last}
        </span>
      </div>
      <h3>
        月度进口笔数{" "}
        <small>
          {s.interval === null ? "2026 年" : "平均间隔 " + s.interval + " 天"}
        </small>
      </h3>
      <div className="bi-plot">
        {monthly.map((n, index) => (
          <div key={index}>
            <b>{n}</b>
            <i
              style={{
                height: Math.max(2, (48 * n) / peak),
                opacity: n ? 1 : 0.18,
              }}
            />
            <small>{index + 1}月</small>
          </div>
        ))}
      </div>
      <h3>
        产品库匹配 <small>按品类推荐 · 示例型号</small>
      </h3>
      {b.mix.map((item) => (
        <div key={item.code} className="bi-pair">
          <span>
            {item.name}
            <small>
              {num(item.units)} 件 · 占 {pct(item.units / b.units)}
            </small>
          </span>
          <b>
            {related.includes(item)
              ? models[products.findIndex((v) => v.code === item.code)]
              : "非目标品类"}
          </b>
        </div>
      ))}
      <h3>
        合作供应商 <small>{s.vendors.length} 家</small>
      </h3>
      {s.vendors.map((v) => (
        <div className="bi-pair" key={v.id}>
          <span>
            {v.name}
            <small>
              {v.country} · {v.period}
              <br />
              最近交易 {v.last}
            </small>
          </span>
          <b>
            {v.count} 笔 · {num(v.units)} 件
          </b>
        </div>
      ))}
      <details>
        <summary>进口明细 · {b.count} 笔</summary>
        <div className="bi-modes">
          {["全部", "目标品类", "从中国进口"].map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => change(m)}
            >
              {m}
            </button>
          ))}
        </div>
        {rows.map((r) => (
          <div className="bi-pair" key={r.id}>
            <span>
              {products[r.product].name} · {r.date}
              <small>
                {sellers[r.seller][0]} · {r.id}
              </small>
            </span>
            <b>{num(r.units)} 件</b>
          </div>
        ))}
        {!rows.length && <p>本期无匹配的演示记录</p>}
      </details>
      <details>
        <summary>查看评分依据 · {s.score} 分</summary>
        {s.parts.map(([name, points, full]) => (
          <div className="bi-pair" key={name}>
            {name}
            <b>
              {points} / {full}
            </b>
          </div>
        ))}
        <p>
          演示按全年笔数和件数、品类占比、采购时间、中国采购占比以及模拟档案评分。分值仅用于建议，不更新原等级。
        </p>
      </details>
      <small>
        <ShieldCheck size={14} />
        演示数据截至 {cutOff}，未核验真实交易或具体型号。
      </small>
    </div>
  );
}
