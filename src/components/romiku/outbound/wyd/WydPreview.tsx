import { Link } from "react-router";
import { lookup } from "../intel/follow";
import { useFollow } from "../intel/useFollow";
import {
  BuyerLine,
  Head,
  Intelligence,
  TradeFilters,
} from "../intel/Intelligence";
import { analyze, satisfies, type Filter } from "../intel/signal";
import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  CirclePause,
  Globe2,
  History,
  LoaderCircle,
  Play,
  Plus,
  Radar,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  example,
  markets,
  roles,
  sources,
  steps,
  task,
  status,
  prospects,
  type Task,
  type Criteria,
  type Prospect,
} from "./demo";
import "./wyd.css";

function Choice({
  title,
  options,
  value,
  onChange,
}: {
  title: string;
  options: string[];
  value: string[];
  onChange: (v: string[]) => void;
}) {
  return (
    <fieldset>
      <legend>{title}</legend>
      <div className="wy-flex">
        {options.map((item) => {
          const active = value.includes(item);
          return (
            <button
              type="button"
              key={item}
              className="wy-choice"
              aria-pressed={active}
              onClick={() =>
                onChange(
                  active ? value.filter((v) => v !== item) : [...value, item],
                )
              }
            >
              {active && <Check size={14} />}
              {item}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function NewTask({ start }: { start: (v: Criteria) => void }) {
  const [form, set] = useState(example);
  const valid = !!(
    form.product.trim() &&
    form.roles.length &&
    form.sources.length
  );
  return (
    <form
      className="wy-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) start({ ...form, product: form.product.trim() });
      }}
    >
      <label>
        目标市场
        <select
          value={form.market}
          onChange={(e) =>
            set({ ...form, market: e.target.value as Criteria["market"] })
          }
        >
          {Object.keys(markets).map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <label>
        开发产品
        <input
          required
          maxLength={64}
          value={form.product}
          onChange={(e) => set({ ...form, product: e.target.value })}
          placeholder="输入产品名称，用顿号分隔"
        />
      </label>
      <Choice
        title="客户类型"
        options={roles}
        value={form.roles}
        onChange={(v) => set({ ...form, roles: v })}
      />
      <Choice
        title="搜索渠道"
        options={sources}
        value={form.sources}
        onChange={(v) => set({ ...form, sources: v })}
      />
      <label>
        筛选要求
        <textarea
          rows={3}
          maxLength={260}
          value={form.requirements}
          onChange={(e) => set({ ...form, requirements: e.target.value })}
        />
      </label>
      <div className="wy-info">
        <ShieldCheck size={18} />
        模拟筛选 10 家候选公司和 2
        条重复记录。使用固定样例，不会实际搜索、消耗额度或写入 CRM。
      </div>
      {!valid && (
        <p role="alert">请填写产品，至少选择一种客户类型和一个搜索渠道。</p>
      )}
      <Button disabled={!valid} type="submit">
        <Sparkles />
        开始模拟开发
      </Button>
    </form>
  );
}

function Company({ row, t }: { row: Prospect; t: Task }) {
  const [tab, select] = useState("采购情报");
  return (
    <>
      <SheetTitle className="pr-8">{row.name}</SheetTitle>
      <SheetDescription>
        {t.market} · {row.city} {row.role} {row.grade} 级
      </SheetDescription>
      <div className="wy-info">
        <ShieldCheck size={18} />
        {row.duplicate
          ? row.duplicate + "，已拦截重复加入。"
          : "以下为虚构示例。未开展真实背调或联系客户。"}
      </div>
      <div className="wy-tabs">
        {["采购情报", "公司调研", "联系人", "跟进建议"].map((v) => (
          <button key={v} aria-pressed={v === tab} onClick={() => select(v)}>
            {v}
          </button>
        ))}
      </div>
      {tab === "采购情报" ? (
        <Intelligence person={row} signal={analyze(row, t.product)} />
      ) : (
        <div className="wy-detail">
          {tab === "公司调研" ? (
            <>
              <h3>采购品类</h3>
              <p>{t.product}</p>
              <h3>评级依据</h3>
              <p>{row.reason}</p>
              <h3>线索来源</h3>
              <p>{row.source} · 模拟来源，尚无核验链接</p>
              <h3>本次筛选要求</h3>
              <p>{t.requirements || "未设置"}</p>
            </>
          ) : tab === "联系人" ? (
            <>
              <h3>建议联系岗位</h3>
              <p>{row.role === "品牌商" ? "产品开发负责人" : "采购负责人"}</p>
              <h3>邮箱与 WhatsApp</h3>
              <p>尚未查询。接入 WYD 后可单独发起联系人及联系方式查找。</p>
            </>
          ) : (
            <>
              <h3>首次沟通</h3>
              <p>
                先确认 {row.name} 是否采购{t.product}，了解常用规格和采购频率。
              </p>
              <h3>下一步</h3>
              <p>
                {row.grade === "A"
                  ? "确认主推型号后准备批发阶梯价和样品方案。"
                  : "先核实采购角色与产品需求，再决定是否提供报价。"}
              </p>
              <h3>提醒与邮件</h3>
              <p>演示期间不会创建跟进提醒或发送邮件。</p>
            </>
          )}
        </div>
      )}
    </>
  );
}

const tabs = ["待审核", "疑似重复", "已加入跟进"];
function reviewRows(t: Task, follow: ReturnType<typeof useFollow>) {
  return prospects(t).map((c) => {
    const match = lookup(c, follow.db);
    return {
      ...c,
      saved: !!match.id,
      recordId: match.id,
      duplicate: match.blocked || "",
      signal: analyze(c, t.product),
    };
  });
}
function Review({
  t,
  follow,
}: {
  t: Task;
  follow: ReturnType<typeof useFollow>;
}) {
  const [tab, change] = useState(0);
  const [search, find] = useState("");
  const [criteria, narrow] = useState<Filter[]>([]);
  const [grade, filter] = useState("");
  const [chosen, choose] = useState<string[]>([]);
  const [focus, show] = useState<Prospect | null>(null);
  const [confirm, ask] = useState(false);
  const rows = reviewRows(t, follow);
  const groups = [
    rows.filter((c) => !c.duplicate && !c.saved),
    rows.filter((c) => c.duplicate),
    rows.filter((c) => c.saved),
  ];
  const visible = groups[tab].filter(
    (c) =>
      satisfies(c, c.signal, criteria) &&
      (!grade || c.grade === grade) &&
      [c.name, c.role, c.city]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  function reset(n: number) {
    change(n);
    find("");
    filter("");
    narrow([]);
    choose([]);
  }
  const all =
    visible.length > 0 && visible.every((c) => chosen.includes(c.name));
  function toggle(names: string[], add: boolean) {
    choose(
      add
        ? [...new Set([...chosen, ...names])]
        : chosen.filter((x) => !names.includes(x)),
    );
  }
  return (
    <section className="wy-panel">
      <div className="wy-tools">
        <div className="wy-tabs">
          {tabs.map((name, i) => (
            <button
              key={name}
              aria-pressed={i === tab}
              onClick={() => {
                if (tab !== i) reset(i);
              }}
            >
              {name}
              <span>{groups[i].length}</span>
            </button>
          ))}
        </div>
        <div className="wy-filter">
          <label>
            <Search size={16} />
            <input
              type="search"
              placeholder="搜索公司、城市"
              aria-label="搜索公司、城市"
              value={search}
              onChange={(e) => find(e.target.value)}
            />
          </label>
          <select
            aria-label="客户等级"
            value={grade}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">全部等级</option>
            {["A", "B", "C"].map((g) => (
              <option key={g} value={g}>
                {g} 级
              </option>
            ))}
          </select>
        </div>
      </div>
      <TradeFilters active={criteria} onChange={narrow} />
      {tab === 0 ? (
        <div className="wy-selectbar">
          <label>
            <input
              type="checkbox"
              aria-label="全选当前结果"
              checked={all}
              disabled={!visible.length}
              onChange={() =>
                toggle(
                  visible.map((c) => c.name),
                  !all,
                )
              }
            />
            全选当前结果
          </label>
          <span aria-live="polite">已选 {chosen.length} 家</span>
          {!!chosen.length && (
            <button aria-label="清空选择" onClick={() => choose([])}>
              <X size={16} />
            </button>
          )}
          <Button
            size="sm"
            disabled={!chosen.length || follow.disabled}
            onClick={() => {
              follow.clear();
              ask(true);
            }}
          >
            加入跟进 <ArrowRight />
          </Button>
        </div>
      ) : (
        <div className="wy-hint">
          {tab === 1
            ? "疑似重复的客户已拦截。只可核对，不会合并或覆盖已有资料。"
            : "已保存在预览版客户库，可在跟进看板中管理。"}
        </div>
      )}
      {follow.error && (
        <p role="alert">
          无法核对客户库，已暂停加入。{" "}
          <Button variant="outline" onClick={follow.reload}>
            重试
          </Button>
        </p>
      )}
      {tab === 2 && (
        <div className="wy-flex p-3">
          <Button asChild variant="outline">
            <Link to="/outbound-development">查看客户库</Link>
          </Button>
          <Button asChild>
            <Link to="/outbound-development?view=board">查看跟进看板</Link>
          </Button>
        </div>
      )}
      <Head />
      {visible.map((c) => (
        <BuyerLine
          key={c.name}
          person={c}
          signal={c.signal}
          open={() => show(c)}
          note={c.duplicate || c.source}
          check={
            c.recordId ? (
              <Link
                className="text-primary text-xs shrink-0"
                to={"/outbound-development?record=" + c.recordId}
              >
                档案
              </Link>
            ) : (
              !tab && (
                <input
                  type="checkbox"
                  aria-label={c.name}
                  checked={chosen.includes(c.name)}
                  onChange={(e) => toggle([c.name], e.target.checked)}
                />
              )
            )
          }
        />
      ))}
      {!visible.length && (
        <div className="wy-empty">
          {search || grade || criteria.length
            ? "没有符合筛选条件的公司"
            : tab === 2
              ? "还没有加入跟进的客户"
              : "本批客户已审核完毕"}
        </div>
      )}
      <Sheet
        open={!!focus}
        onOpenChange={(open) => {
          if (!open) show(null);
        }}
      >
        <SheetContent className="wy-drawer">
          {focus && <Company row={focus} t={t} />}
        </SheetContent>
      </Sheet>
      <Dialog
        open={confirm}
        onOpenChange={(v) => {
          if (!follow.busy) ask(v);
        }}
      >
        <DialogContent className="wy-modal">
          <DialogTitle>确认将 {chosen.length} 家公司加入跟进？</DialogTitle>
          <DialogDescription>
            选中的模拟公司会保存至独立预览版客户库，并显示在看板「未联系」。不创建正式客户，不发送消息。
          </DialogDescription>
          <ul>
            {chosen.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
          <div className="wy-flex justify-end">
            <Button
              variant="outline"
              disabled={follow.busy}
              onClick={() => ask(false)}
            >
              返回核对
            </Button>
            {follow.failure && <p role="alert">{follow.failure}</p>}
            <Button
              disabled={follow.disabled}
              onClick={async () => {
                const items = rows.filter(
                  (r) => chosen.includes(r.name) && !r.duplicate,
                );
                if (
                  await follow.add(
                    items.map((lead) => ({
                      lead,
                      origin: "AI 自主开发",
                      product: t.product,
                    })),
                  )
                ) {
                  ask(false);
                  reset(2);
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

function Progress({ t, pause }: { t: Task; pause: () => void }) {
  const current = Math.floor((t.progress * steps.length) / 100);
  return (
    <section className="wy-panel wy-running">
      <div className="wy-flex">
        <h2>
          {t.paused ? "任务已暂停" : "正在模拟开发"} {t.progress}%
        </h2>
        <Button variant="outline" onClick={pause}>
          {t.paused ? (
            <>
              <Play />
              继续任务
            </>
          ) : (
            <>
              <CirclePause />
              暂停任务
            </>
          )}
        </Button>
      </div>
      <progress value={t.progress} max={100} aria-label="模拟开发进度" />
      {steps.map((name, i) => (
        <div className="wy-step" key={name} data-active={i <= current}>
          {i < current ? (
            <CheckCircle2 color="#169977" />
          ) : i === current && !t.paused ? (
            <LoaderCircle className="animate-spin" />
          ) : (
            <Circle />
          )}
          {name}
          <small>
            {i < current
              ? "已完成"
              : i === current
                ? t.paused
                  ? "已暂停"
                  : "进行中"
                : "等待中"}
          </small>
        </div>
      ))}
    </section>
  );
}

export default function WydPreview({ switcher }: { switcher: ReactNode }) {
  const [tasks, setTasks] = useState<Task[]>(() => [task(example, 0)]);
  const [active, open] = useState(0);
  const [panel, setPanel] = useState<"new" | "history" | null>(null);
  const follow = useFollow();
  const linked = tasks.map((item) => ({
    ...item,
    saved: (item.progress === 100 ? prospects(item) : [])
      .filter((c) => lookup(c, follow.db).id)
      .map((c) => c.name),
  }));
  const t = linked.find((x) => x.id === active)!;
  const current = t.progress === 100 ? reviewRows(t, follow) : [];
  const running = tasks.some((x) => x.progress < 100 && !x.paused);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(
      () =>
        setTasks((prev) =>
          prev.map((x) =>
            x.paused || x.progress >= 100
              ? x
              : { ...x, progress: Math.min(100, x.progress + 2) },
          ),
        ),
      240,
    );
    return () => window.clearInterval(id);
  }, [running]);
  function update(next: Task) {
    setTasks((prev) => prev.map((x) => (x.id === next.id ? next : x)));
  }
  function view(id: number) {
    open(id);
    setPanel(null);
    window.scrollTo(0, 0);
  }
  const ready = t.progress === 100;
  return (
    <section className="ds-page wy-page">
      <div className="ds-page-heading flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <h1>外贸开发</h1>
          {switcher}
        </div>
        <div className="wy-flex">
          <Button variant="outline" onClick={() => setPanel("history")}>
            <History />
            任务记录
          </Button>
          <Button onClick={() => setPanel("new")}>
            <Plus />
            新建开发任务
          </Button>
        </div>
      </div>
      <div className="wy-hero">
        <div className="wy-kicker">
          <Radar size={18} /> WYD 自主开发 <span>{status(t)}</span>
        </div>
        <h2>
          {t.market} · {t.product}
        </h2>
        <div className="wy-audience">
          {t.roles.join("、")} · {t.sources.length} 个搜索渠道
        </div>
        <div className="wy-stats">
          {ready ? (
            <>
              <span>
                <b>{current.filter((c) => !c.saved && !c.duplicate).length}</b>
                待审核
              </span>
              <span>
                <b>
                  {
                    current.filter(
                      (x) => x.grade === "A" && !x.duplicate && !x.saved,
                    ).length
                  }
                </b>
                A 级客户
              </span>
              <span>
                <b>{current.filter((c) => c.duplicate).length}</b>疑似重复
              </span>
              <span>
                <b>{t.saved.length}</b>已加入跟进
              </span>
            </>
          ) : (
            <span>
              <Globe2 size={18} /> {t.sources.join("、")}
            </span>
          )}
        </div>
      </div>
      <div className="wy-notice">
        <ShieldCheck size={16} />
        模拟数据 · 仅确认加入的公司会保存在预览版客户库。任务离开后重置。
      </div>
      {ready ? (
        <Review key={t.id} t={t} follow={follow} />
      ) : (
        <Progress t={t} pause={() => update({ ...t, paused: !t.paused })} />
      )}
      <Sheet
        open={!!panel}
        onOpenChange={(v) => {
          if (!v) setPanel(null);
        }}
      >
        <SheetContent className="wy-drawer">
          <SheetTitle>
            {panel === "new" ? "新建开发任务" : "任务记录"}
          </SheetTitle>
          <SheetDescription>
            {panel === "new"
              ? "选择市场和产品，预览 WYD 开发流程。"
              : "本次演示中的任务，点击可切换查看。"}
          </SheetDescription>
          {panel === "new" ? (
            <NewTask
              start={(v) => {
                const id = tasks.length;
                setTasks((prev) => [task(v, id), ...prev]);
                view(id);
              }}
            />
          ) : (
            linked.map((x) => (
              <button
                className="wy-task"
                key={x.id}
                aria-current={x.id === active}
                onClick={() => view(x.id)}
              >
                <span>
                  {x.market} · {x.product}
                  <small>
                    <Users size={14} />
                    {x.id ? "任务 " + x.id : "示例任务"} {status(x)} ·{" "}
                    {x.progress < 100
                      ? x.progress + "%"
                      : "已加入跟进 " + x.saved.length + " 家"}
                  </small>
                </span>
                <ChevronRight size={18} />
              </button>
            ))
          )}
        </SheetContent>
      </Sheet>
    </section>
  );
}
