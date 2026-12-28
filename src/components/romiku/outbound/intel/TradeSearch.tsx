import {
  centres,
  sources,
  type Research,
} from "../../../../../shared/publicResearch";
import { MapPin, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Globe, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogTitle,
  DialogDescription,
  DialogContent,
} from "@/components/ui/dialog";
import {
  dianFile,
  dianIndex,
  sunatIndex,
  sunatFile,
  publicLink,
  type TradeReport,
} from "../../../../../shared/tradeSources";
import { requestArchive } from "./loadArchive";
import { prepareReport, type LiveResult } from "./liveTrade";
import type { Buyer } from "./archive";

export function SourceLink({ url, title }: { url: string; title: string }) {
  const link = publicLink(url);
  return link ? (
    <a
      className="text-indigo-700 underline underline-offset-4"
      href={link}
      target="_blank"
      rel="noopener noreferrer"
    >
      {title} ↗
    </a>
  ) : (
    <>{title}</>
  );
}
export function TradeLinks({ co, file }: { co: boolean; file: string }) {
  return (
    <span className="inline-flex flex-wrap gap-x-4 text-sm">
      <SourceLink
        url={co ? dianIndex : sunatIndex}
        title={co ? "DIAN 官方目录" : "SUNAT 官方目录"}
      />
      <SourceLink
        url={co ? dianFile(file) : sunatFile(file)}
        title={co ? "年度原表 ZIP" : "周报原表 ZIP"}
      />
    </span>
  );
}

export function TradeSearch({
  customs,
  archive,
  apply,
  discover,
}: {
  customs: boolean;
  archive: Buyer[];
  apply: (data: LiveResult) => void;
  discover: (data: Research) => void;
}) {
  const [open, toggle] = useState(false),
    [market, choose] = useState("sunat"),
    [code, edit] = useState("3304300000"),
    [tax, setTax] = useState(""),
    [busy, wait] = useState(false),
    [msg, report] = useState("");
  const active = useRef<AbortController | null>(null);
  const co = market === "dian",
    hs = code.trim(),
    number = tax.trim();
  const [place, setPlace] = useState("3936456"),
    [keyword, setKeyword] = useState("美甲"),
    [country, setCountry] = useState("秘鲁"),
    [six, setSix] = useState("330430"),
    [month, setMonth] = useState(() => {
      const n = new Date();
      return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - 3, 1))
        .toISOString()
        .slice(0, 7);
    }),
    [page, setPage] = useState("1"),
    [rfc, setRfc] = useState("");
  const online = market === "web" || market === "map",
    extended = Object.hasOwn(sources, market);
  const valid =
    market === "web"
      ? !!keyword.trim()
      : market === "map"
        ? true
        : market === "mx"
          ? /^[A-ZÑ&]{3}\d{6}[A-Z0-9]{3}$/.test(rfc)
          : extended
            ? /^\d{6}$/.test(six) && (market !== "gb" || !!month)
            : /^\d{10}$/.test(hs) &&
              (!number || (co ? /^\d{5,12}$/ : /^20\d{9}$/).test(number));
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    [],
  );
  function close() {
    active.current?.abort();
    active.current = null;
    wait(false);
    toggle(false);
    report("");
  }
  async function run() {
    if (!valid || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    wait(true);
    report("");
    const timer = setTimeout(() => controller.abort(), 105000);
    try {
      if (extended) {
        const params = new URLSearchParams({ research: market });
        if (market === "web") {
          params.set("country", country);
          params.set("keyword", keyword.trim());
        } else if (market === "map") params.set("place", place);
        else if (market === "mx") params.set("rfc", rfc);
        else {
          params.set("hs", six);
          if (market === "gb") {
            params.set("month", month.replace("-", ""));
            params.set("page", page);
          }
        }
        const data: Research = await (
          await requestArchive("?" + params, controller.signal)
        ).json();
        if (active.current !== controller) return;
        if (data.kind !== market) throw Error("返回来源不符。");
        discover(data);
        close();
        return;
      }
      const r = await requestArchive(
        "?" + new URLSearchParams({ live: market, hs, tax: number }),
        controller.signal,
      );
      const data: TradeReport = await r.json();
      if (active.current !== controller) return;
      if (data.hs !== hs || "year" in data !== co)
        throw Error("数据来源不匹配，请重试。");
      apply(prepareReport(data, archive, !customs));
      close();
    } catch (e) {
      if (active.current === controller)
        report(
          controller.signal.aborted
            ? "读取超时，请稍后重试。"
            : e instanceof Error && !(e instanceof TypeError)
              ? e.message
              : "连接失败，请稍后重试。",
        );
    } finally {
      clearTimeout(timer);
      if (active.current === controller) {
        wait(false);
        active.current = null;
      }
    }
  }
  const label = customs ? "实时查海关" : "按进口记录找客户";
  return (
    <>
      {!customs && (
        <>
          <Button
            variant="outline"
            onClick={() => {
              choose("map");
              toggle(true);
            }}
          >
            <MapPin />
            免费地图
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              choose("web");
              toggle(true);
            }}
          >
            <Search />
            企业官网
          </Button>
        </>
      )}
      <Button
        onClick={() => {
          if (online) choose("sunat");
          toggle(true);
        }}
      >
        <Globe />
        {label}
      </Button>
      <Dialog open={open} onOpenChange={(v) => (v ? toggle(true) : close())}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogTitle>
            {online
              ? market === "map"
                ? "免费地图找客户"
                : "搜索企业官网"
              : label}
          </DialogTitle>
          <DialogDescription>
            {online
              ? "按需查询公开商家，结果不代表进口记录。"
              : extended
                ? "按所选国家的公开范围查询。"
                : customs
                  ? "查询公开数据，保留全部匹配企业。"
                  : "按税号排除现有档案里的企业，优先展示有中国原产记录的候选。"}
            仅确认加入跟进后才入库。
          </DialogDescription>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run();
            }}
            className="space-y-4 text-sm"
          >
            <fieldset disabled={busy} className="grid min-w-0 gap-3">
              {online ? (
                market === "map" ? (
                  <>
                    <label>
                      查询城市
                      <select
                        value={place}
                        className="wa-field"
                        onChange={(e) => setPlace(e.target.value)}
                      >
                        {centres.map(([c, t, k]) => (
                          <option value={k} key={k}>
                            {c} · {t}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p>
                      查询市中心 3.5 公里内的美容及化妆品商家，最多 80
                      个点。同名门店合并。请勿批量请求。
                    </p>
                    <p>
                      <SourceLink
                        title="© OpenStreetMap contributors"
                        url="https://www.openstreetmap.org/copyright"
                      />{" "}
                      ·{" "}
                      <SourceLink
                        title="GeoNames 城市中心 CC BY"
                        url={"https://www.geonames.org/" + place + "/"}
                      />
                    </p>
                  </>
                ) : (
                  <>
                    <label>
                      官网市场
                      <select
                        value={country}
                        className="wa-field"
                        onChange={(e) => setCountry(e.target.value)}
                      >
                        {["秘鲁", "哥伦比亚", "墨西哥", "厄瓜多尔", "智利"].map(
                          (c) => (
                            <option key={c}>{c}</option>
                          ),
                        )}
                      </select>
                    </label>
                    <label>
                      品牌、公司或产品
                      <input
                        className="wa-field"
                        maxLength={55}
                        value={keyword}
                        onChange={(e) => setKeyword(e.target.value)}
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {[
                        "美甲",
                        "甲油胶",
                        "指甲油",
                        "美甲灯",
                        "打磨机",
                        "批发",
                      ].map((x) => (
                        <button
                          type="button"
                          key={x}
                          className="rounded-lg bg-violet-50 text-indigo-800 p-2"
                          onClick={() => setKeyword(x)}
                        >
                          {x}
                        </button>
                      ))}
                    </div>
                    <p>
                      查询精选官网和 WYD
                      已知产品页，支持上方中文快捷词及原文。不会将 CRM
                      数据提交给搜索引擎。
                    </p>
                  </>
                )
              ) : (
                <>
                  <label>
                    官方来源
                    <select
                      className="wa-field"
                      value={market}
                      onChange={(e) => {
                        choose(e.target.value);
                        setTax("");
                        report("");
                      }}
                    >
                      <option value="sunat">秘鲁 · SUNAT 最新周报</option>
                      <option value="dian">哥伦比亚 · DIAN 最新累计目录</option>
                      <option value="gb">{sources.gb}</option>
                      <option value="ca">{sources.ca}</option>
                      {customs && <option value="mx">{sources.mx}</option>}
                    </select>
                  </label>
                  {market === "mx" ? (
                    <>
                      <label>
                        企业 RFC
                        <input
                          className="wa-field"
                          value={rfc}
                          placeholder="12 位法人税号"
                          onChange={(e) =>
                            setRfc(e.target.value.trim().toUpperCase())
                          }
                        />
                      </label>
                      <p>仅核对企业登记，不作为采购证明，不生成客户。</p>
                    </>
                  ) : extended ? (
                    <>
                      <label>
                        6 位商品编码（HS）
                        <input
                          className="wa-field"
                          inputMode="numeric"
                          value={six}
                          onChange={(e) => setSix(e.target.value)}
                        />
                      </label>
                      {market === "gb" ? (
                        <>
                          <label>
                            统计月份
                            <input
                              type="month"
                              className="wa-field"
                              value={month}
                              onChange={(e) => setMonth(e.target.value)}
                            />
                          </label>
                          <label>
                            数据页
                            <select
                              className="wa-field"
                              value={page}
                              onChange={(e) => setPage(e.target.value)}
                            >
                              {["1", "2", "3"].map((n) => (
                                <option key={n} value={n}>
                                  第 {n} 页 · 最多 100 条
                                </option>
                              ))}
                            </select>
                          </label>
                        </>
                      ) : (
                        <p>
                          按最新公开年度查询主要进口商，名单不覆盖所有企业。
                        </p>
                      )}
                    </>
                  ) : (
                    <>
                      <p className="rounded-xl bg-violet-50 p-3 text-indigo-950 leading-6">
                        {co
                          ? "仅匹配企业主要进口商品编码，未披露逐票日期、原产国和该品类金额。"
                          : "可查逐票商品和原产国。每次检查最新目录，同一周文件最多复用 5 分钟。"}
                      </p>
                      <label>
                        10 位商品编码（HS）
                        <input
                          inputMode="numeric"
                          className="wa-field"
                          value={code}
                          onChange={(e) => edit(e.target.value)}
                        />
                      </label>
                      <small className="text-muted-foreground">
                        {hs === "3304300000"
                          ? "美甲及足部护理制剂，不含所有美甲设备。"
                          : "请按当地税则核对编码。"}{" "}
                      </small>
                      <label>
                        {co
                          ? "NIT（不含校验位，可选）"
                          : "RUC（20 开头的 11 位企业税号，可选）"}
                        <input
                          inputMode="numeric"
                          className="wa-field"
                          placeholder="留空查全部匹配企业"
                          value={tax}
                          onChange={(e) => setTax(e.target.value)}
                        />
                      </label>
                    </>
                  )}
                  <p className="text-xs text-muted-foreground">
                    仅供手动核对 ·{" "}
                    <SourceLink
                      title="智利海关"
                      url="https://datos.gob.cl/organization/servicio_nacional_de_aduanas?_tags_limit=0&tags=DIN"
                    />{" "}
                    ·{" "}
                    <SourceLink
                      title="厄瓜多尔海关"
                      url="https://www.datosabiertos.gob.ec/dataset/datos-de-declaraciones-aduaneras-de-importacion-regimen-general"
                    />
                  </p>
                </>
              )}
            </fieldset>
            {!valid && !extended && (
              <p role="alert">请核对商品编码和企业税号的位数。</p>
            )}
            {msg && (
              <p role="alert" className="text-red-700">
                {msg}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={close}>
                取消
              </Button>
              <Button type="submit" disabled={!valid || busy}>
                {busy ? (
                  <>
                    <LoaderCircle className="animate-spin" />
                    正在读取公开资料…
                  </>
                ) : extended ? (
                  "开始查询"
                ) : (
                  "查询最新一期"
                )}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
