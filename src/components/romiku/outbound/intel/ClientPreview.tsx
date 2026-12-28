import { useState, type ReactNode } from "react";
import { ArrowLeft, Search, Ship, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { BuyerLine, Head, Intelligence, TradeFilters } from "./Intelligence";
import {
  analyze,
  examples,
  satisfies,
  type Filter,
  type Person,
} from "./signal";
import { products } from "../customs/trade";

export default function ClientPreview({
  formal,
  back,
  switcher,
}: {
  formal: boolean;
  back: () => void;
  switcher?: ReactNode;
}) {
  const [active, filter] = useState<Filter[]>([]);
  const [focus, open] = useState<Person | null>(null);
  const [keyword, search] = useState("");
  const [product, change] = useState("");
  const [sort, order] = useState("score");
  const people = examples(formal).map((person) => ({
    person,
    s: analyze(person, product),
  }));
  const visible = people
    .filter(
      ({ person: p, s }) =>
        satisfies(p, s, active) &&
        [p.name, p.country, p.city, p.role]
          .join(" ")
          .toLowerCase()
          .includes(keyword.trim().toLowerCase()),
    )
    .sort((a, b) => {
      if (sort === "recent")
        return (a.s?.days ?? Infinity) - (b.s?.days ?? Infinity);
      if (sort === "count")
        return (b.s?.buyer.count ?? -1) - (a.s?.buyer.count ?? -1);
      return (b.s?.score ?? -1) - (a.s?.score ?? -1);
    });
  const [detail, setDetail] = useState("采购情报");
  const total = visible.filter((x) => x.s);
  return (
    <section className="ds-page bi-view">
      <div className="ds-page-heading flex flex-wrap items-center gap-3">
        <h1>{formal ? "正式客户" : "外贸开发"}</h1>
        {switcher}
        <Button className="ml-auto" variant="outline" onClick={back}>
          <ArrowLeft />
          返回客户列表
        </Button>
      </div>
      <div className="bi-banner">
        <div>
          <h2>
            <Ship size={21} />
            客户采购情报
          </h2>
          <p>
            2026 年模拟档案 ·{" "}
            {formal
              ? "仅展示有 ROMIKU 订单的客户"
              : "潜在客户 · 海关进口不代表已向我们下单"}
          </p>
        </div>
        <div className="bi-totals">
          <span>
            <b>{visible.length}</b>
            {formal ? "已下单客户" : "潜在客户"}
          </span>
          <span>
            <b>{total.length}</b>有进口记录
          </span>
          <span>
            <b>{total.filter((x) => x.s?.recent).length}</b>近 90 天采购
          </span>
          <span>
            <b>{visible.length - total.length}</b>待核实
          </span>
        </div>
      </div>
      <section className="bi-panel">
        <div className="bi-toolbar">
          <label>
            <Search size={16} />
            <input
              type="search"
              value={keyword}
              aria-label="搜索客户或国家"
              placeholder="搜索客户、国家或城市"
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <select
            aria-label="目标产品"
            value={product}
            onChange={(e) => change(e.target.value)}
          >
            <option value="">全部产品</option>
            {products.map((p) => (
              <option key={p.code}>{p.name}</option>
            ))}
          </select>
          <select
            aria-label="采购排序"
            value={sort}
            onChange={(e) => order(e.target.value)}
          >
            <option value="score">评分优先</option>
            <option value="recent">最近进口</option>
            <option value="count">笔数优先</option>
          </select>
        </div>
        <TradeFilters active={active} onChange={filter} formal={formal} />
        <Head />
        {visible.map(({ person: p, s }) => (
          <BuyerLine
            key={p.name}
            person={p}
            note={p.orderNo ? "本公司订单 " + p.orderNo : undefined}
            signal={s}
            open={() => {
              setDetail("采购情报");
              open(p);
            }}
          />
        ))}
        {!visible.length && (
          <div className="bi-pending">
            没有符合条件的演示客户
            <Button
              variant="outline"
              onClick={() => {
                filter([]);
                search("");
                change("");
              }}
            >
              重置条件
            </Button>
          </div>
        )}
      </section>
      <div className="bi-note">
        <ShieldCheck size={15} />
        中国笔数指供应商位于中国的交易。演示分值仅供参考，高匹配指目标品类件数占比至少
        60%。
      </div>
      <Sheet
        open={!!focus}
        onOpenChange={(v) => {
          if (!v) open(null);
        }}
      >
        <SheetContent className="bi-drawer">
          <SheetTitle>{focus?.name}</SheetTitle>
          <SheetDescription>
            {focus?.country} · {focus?.city} · {focus?.role} · {focus?.grade} 级
            · 模拟档案
          </SheetDescription>
          <div className="bi-modes">
            {["客户资料", "采购情报"].map((label) => (
              <button
                key={label}
                aria-pressed={detail === label}
                onClick={() => setDetail(label)}
              >
                {label}
              </button>
            ))}
          </div>
          {focus &&
            (detail === "采购情报" ? (
              <Intelligence person={focus} signal={analyze(focus, product)} />
            ) : (
              <div className="bi-detail">
                {[
                  ["公司名称", focus.name],
                  ["市场", focus.country + " · " + focus.city],
                  ["客户类型", focus.role],
                  ["档案", focus.orderNo ? "正式客户" : "外贸开发"],
                  ["ROMIKU 订单", focus.orderNo ?? "尚未下单"],
                  ["联系状态", focus.contacted ? "已联系" : "尚未联系"],
                  ["原价值等级", focus.grade],
                ].map(([k, v]) => (
                  <div key={k} className="bi-pair">
                    {k}
                    <b>{v}</b>
                  </div>
                ))}
              </div>
            ))}
        </SheetContent>
      </Sheet>
    </section>
  );
}
