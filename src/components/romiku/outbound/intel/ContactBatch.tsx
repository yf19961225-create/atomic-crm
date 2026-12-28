import { useQueryClient } from "@tanstack/react-query";
import { useContext, useEffect, useRef, useState } from "react";
import { Check, Layers, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  contactStats,
  type Contacts,
} from "../../../../../shared/contactEvidence";
import type { Buyer, Profile } from "./archive";
import { contactOptions, LookupScope } from "./contactQueries";
import { ContactResults } from "./ContactResults";
type Item = {
  profile: Profile;
  data?: Contacts;
  error?: boolean;
  active?: boolean;
};
export function ContactBatch({ selected }: { selected: Buyer[] }) {
  const qc = useQueryClient(),
    scope = useContext(LookupScope);
  const [open, setOpen] = useState(false),
    [deep, mode] = useState(true),
    [consent, allow] = useState(false);
  const [items, setItems] = useState<Item[]>([]),
    [running, busy] = useState(false),
    [focus, view] = useState("");
  const run = useRef<AbortController | null>(null);
  useEffect(() => () => run.current?.abort(), []);
  const complete = items.filter((x) => x.data || x.error),
    errors = items.filter((x) => x.error);
  const results = items.flatMap((x) => (x.data ? [contactStats(x.data)] : []));
  const limited = items.some((x) => x.data?.searchStatus === "limited");
  const stopped = !running && items.length > complete.length;
  function stop() {
    run.current?.abort();
    run.current = null;
    busy(false);
    setItems((old) => old.map((x) => ({ ...x, active: false })));
  }
  function reset() {
    stop();
    setItems([]);
    view("");
  }
  async function start(retry = false) {
    if (run.current) return;
    const queue: Item[] = retry
      ? items.map((x) => (x.data ? x : { profile: x.profile }))
      : selected.map((x) => ({ profile: x.summary }));
    if (!queue.length) return;
    const controller = new AbortController();
    run.current = controller;
    busy(true);
    view("");
    setItems(queue);
    let paused = false;
    for (let i = 0; i < queue.length; i++) {
      if (controller.signal.aborted) return;
      const { profile, data } = queue[i];
      if (data) continue;
      const options = contactOptions(scope, profile, deep, consent, paused);
      const cancel = () =>
        void qc.cancelQueries({ queryKey: options.queryKey, exact: true });
      controller.signal.addEventListener("abort", cancel, { once: true });
      function update(item: Item) {
        if (!controller.signal.aborted)
          setItems((rows) => rows.map((x, j) => (i === j ? item : x)));
      }
      update({ profile, active: true });
      try {
        const result = await qc.fetchQuery(options);
        if (result.searchStatus === "limited") paused = true;
        update({ profile, data: result });
      } catch {
        update({ profile, error: true });
      } finally {
        controller.signal.removeEventListener("abort", cancel);
      }
    }
    if (!controller.signal.aborted) {
      busy(false);
      run.current = null;
    }
  }
  return (
    <>
      <Button
        variant="outline"
        disabled={!selected.length}
        onClick={() => {
          reset();
          allow(false);
          setOpen(true);
        }}
      >
        <Layers size={15} />
        批量查询
      </Button>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!v) stop();
          setOpen(v);
        }}
      >
        <DialogContent className="wa-dialog sm:max-w-2xl max-h-[86dvh] overflow-y-auto [overflow-wrap:anywhere]">
          <DialogTitle>批量查询联系人</DialogTitle>
          <DialogDescription>
            已选 {selected.length} 家 ·
            按顺序查询，结果仅在当前页面暂存。不会加入跟进或发送消息。
          </DialogDescription>
          <fieldset disabled={running} className="space-y-3 min-w-0">
            <div className="grid grid-cols-2 gap-2">
              {[false, true].map((x) => (
                <button
                  type="button"
                  key={String(x)}
                  aria-pressed={deep === x}
                  onClick={() => {
                    if (deep !== x) {
                      reset();
                      mode(x);
                    }
                  }}
                  className={
                    "rounded-xl p-3 border text-left " +
                    (deep === x
                      ? "border-violet-500 bg-violet-50 text-indigo-900"
                      : "border-slate-200")
                  }
                >
                  <strong className="flex items-center justify-between text-sm">
                    {x ? "深度查询" : "普通查询"}
                    {deep === x && <Check size={16} />}
                  </strong>
                  <span className="block text-xs mt-1 leading-5 text-slate-600">
                    {x
                      ? "扩查官网、采购岗位与公开网页"
                      : "企业登记及官网常用页面"}
                  </span>
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => {
                  reset();
                  allow(e.target.checked);
                }}
              />
              同时查公司公共邮箱（备用）
            </label>
          </fieldset>
          {deep && (
            <p className="text-xs text-muted-foreground">
              仅用免费来源。会用公开企业名称及岗位词搜索，限流后本批次继续核对官网和登记资料。
            </p>
          )}
          {items.length > 0 && (
            <>
              <div
                role="status"
                className="rounded-xl p-3 bg-slate-50 space-y-2"
              >
                <div className="flex justify-between text-sm">
                  <strong>
                    {running ? "查询中" : stopped ? "已停止" : "查询结束"}
                  </strong>
                  <span>
                    {complete.length} / {items.length}
                  </span>
                </div>
                <progress
                  className="block w-full h-1.5 accent-indigo-600"
                  value={complete.length}
                  max={items.length}
                />
                <p className="text-xs leading-5">
                  有姓名 {results.filter((x) => x.people).length} 家 · 本人邮箱{" "}
                  {results.filter((x) => x.email).length} 家 · 本人 WhatsApp{" "}
                  {results.filter((x) => x.direct).length} 家 · 企业 WhatsApp{" "}
                  {results.filter((x) => x.company).length} 家
                </p>
                {(limited ||
                  errors.length > 0 ||
                  results.some((x) => x.partial)) && (
                  <p className="text-xs text-amber-800">
                    {limited ? "免费网页搜索限流。" : ""}部分来源不全{" "}
                    {results.filter((x) => x.partial).length} 家，查询失败{" "}
                    {errors.length} 家。
                  </p>
                )}
              </div>
              <div className="divide-y border-y">
                {items.map(({ profile: p, data, error, active }) => {
                  const selectedRow = focus === p.id;
                  return (
                    <div key={p.id} className="py-2">
                      <button
                        type="button"
                        disabled={!data}
                        aria-expanded={selectedRow}
                        className="w-full flex items-center justify-between gap-2 text-left text-sm py-1"
                        onClick={() => view(selectedRow ? "" : p.id)}
                      >
                        <span className="min-w-0">
                          <strong>{p.name}</strong>
                          {data && (
                            <span className="block text-xs leading-5 text-muted-foreground">
                              {data.people[0]?.name || "暂无具名联系人"}
                              {data.people.some((x) => x.email)
                                ? " · 本人邮箱"
                                : ""}
                              {data.people.some((x) => x.whatsapp)
                                ? " · 本人 WhatsApp"
                                : ""}
                              {data.whatsapp.length ? " · 企业 WhatsApp" : ""}
                              {data.backup?.length ? " · 公共邮箱" : ""}
                              {contactStats(data).partial ? " · 来源不全" : ""}
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 text-xs text-indigo-700">
                          {active ? (
                            <LoaderCircle className="animate-spin" size={16} />
                          ) : error ? (
                            "失败"
                          ) : data ? (
                            selectedRow ? (
                              "收起"
                            ) : (
                              "详情"
                            )
                          ) : stopped ? (
                            "未查询"
                          ) : (
                            "等待"
                          )}
                        </span>
                      </button>
                      {selectedRow && data && (
                        <ContactResults key={p.id} profile={p} report={data} />
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
          <div className="sticky bottom-0 bg-white flex flex-wrap gap-2 justify-end py-2">
            {running ? (
              <Button variant="outline" onClick={stop}>
                停止查询
              </Button>
            ) : (
              <>
                <Button variant="outline" onClick={() => setOpen(false)}>
                  关闭
                </Button>
                {(!items.length || stopped || errors.length > 0) && (
                  <Button
                    disabled={!selected.length}
                    onClick={() => void start(!!items.length)}
                  >
                    {stopped
                      ? "继续查询"
                      : errors.length
                        ? "重试失败项"
                        : "开始批量查询"}
                  </Button>
                )}
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
