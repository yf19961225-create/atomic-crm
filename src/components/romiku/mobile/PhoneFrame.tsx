import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useGetIdentity } from "ra-core";
import {
  Bell,
  Boxes,
  CalendarDays,
  ChevronRight,
  ChevronDown,
  CircleUserRound,
  ClipboardList,
  Factory,
  FileText,
  HandCoins,
  House,
  Landmark,
  PackageCheck,
  Plus,
  Search,
  Settings2,
  Truck,
  UserPlus,
  Users,
  Wallet,
  Ellipsis,
  Eye,
  EyeOff,
  ArrowUpRight,
  AlertCircle,
  CheckCheck,
  ChevronLeft,
  RefreshCw,
  CircleCheck,
  BellRing,
  NotebookPen,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { getSupabaseClient } from "@/components/atomic-crm/providers/supabase/supabase";
import { workflowStatusLabels } from "../shared/workflowStatus";
import { documentStatusLabel } from "../commercialLabels";
import {
  agenda,
  factoryDate,
  reviewLabel,
  labels,
  local,
  money,
  preferences,
  notificationBatch,
  section,
  type Kind,
  type Prefs,
  type Row,
  type Source,
  type State,
} from "../../../../supabase/functions/_shared/romikuPhone";
import { currentDevice, support, testDevice, togglePush } from "./push";
import "./phone.css";
const messages = "/?phone=messages",
  mine = "/?phone=me",
  orders = "/?phone=orders";
const quick = [
  ["收款", "/receivables", Wallet],
  ["生产", "/production", Factory],
  ["装箱发货", "/packing-shipping", Truck],
  ["产品库", "/product-library", Boxes],
] as const;
const creates = [
  ["新建提醒", "/calendar/tasks/new", BellRing],
  ["登记收款", "/receivables", HandCoins],
  ["新建客户", "/formal-customers?record=new", UserPlus],
  ["新建报价单", "/quotes/new", FileText],
  ["新建订单", "/orders/new", ClipboardList],
  ["新建生产单", "/production/new", Factory],
] as const;
const categories = [
  "全部",
  "未读",
  "逾期",
  "收款",
  "生产",
  "发货",
  "跟进",
  "任务",
  "稍后",
  "记录",
];
const icons: Record<string, typeof Bell> = {
  收款: Landmark,
  生产: Factory,
  发货: PackageCheck,
  跟进: Users,
  任务: NotebookPen,
};
const pathFor = (r: Row) =>
  r.href + (section(r.kind) === "收款" ? "?tab=payments" : "");
const shortDate = (now: number) => {
  const d = new Date(now + 28800000);
  return (
    d.getUTCMonth() +
    1 +
    "月" +
    d.getUTCDate() +
    "日  星期" +
    "日一二三四五六"[d.getUTCDay()]
  );
};
function totals(items: { currency: string; remaining: number }[]) {
  const out = new Map<string, number>();
  for (const o of items)
    if (o.remaining > 0)
      out.set(
        o.currency,
        (out.get(o.currency) || 0) + Math.round(o.remaining * 100),
      );
  return Array.from(out, ([code, n]) => code + " " + money(n / 100));
}
function Today({ s, rows, now }: { s: Source; rows: Row[]; now: number }) {
  const [hidden, hide] = useState(
    () => sessionStorage.getItem("romiku-mask") === "1",
  );
  const amounts = totals(
    s.orders.filter(
      (o) => !["draft", "voided", "cancelled"].includes(o.status),
    ),
  );
  const late = rows.filter((r) => r.left < 0);
  const sum = totals(
    s.items
      .filter(
        (i) =>
          ["deposit", "balance"].includes(i.kind) &&
          late.some((r) => r.kind === i.kind && r.href === "/orders/" + i.id),
      )
      .map((i) => ({ currency: i.currency!, remaining: i.amount! })),
  );
  const metrics = [
    ["已逾期", late.length, "逾期"],
    [
      "今日交货",
      rows
        .filter((r) => r.left === 0 && r.kind === "factory" && !r.review)
        .reduce((n, r) => n + r.count, 0),
      "生产",
    ],
    [
      "今日发货",
      rows.filter((r) => r.left === 0 && r.kind === "delivery").length,
      "发货",
    ],
  ] as const;
  return (
    <>
      <div className="ph-heading">
        <h1>工作台</h1>
        <Link to="/calendar">
          {shortDate(now)} <CalendarDays size={16} />
        </Link>
      </div>
      <div className="ph-hero">
        <svg
          viewBox="0 0 400 142"
          aria-hidden="true"
          preserveAspectRatio="none"
        >
          {Array.from({ length: 24 }, (_, i) => (
            <path
              key={i}
              d={
                "M 80 " +
                (145 + i * 3) +
                " Q 220 " +
                (20 + i * 5) +
                " 290 " +
                (84 + i * 2) +
                " T 425 " +
                (5 - i * 3)
              }
            />
          ))}
        </svg>
        <button
          onClick={() => {
            sessionStorage.setItem("romiku-mask", hidden ? "0" : "1");
            hide(!hidden);
          }}
          aria-label={hidden ? "显示金额" : "隐藏金额"}
        >
          {s.allOrders ? "全部待收款" : "我的待收款"}{" "}
          {hidden ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
        <Link className="ph-amount" to="/receivables">
          {hidden
            ? "••••••"
            : amounts.length
              ? amounts.map((a) => (
                  <span key={a}>
                    <small>{a.split(" ")[0]}</small> {a.split(" ")[1]}
                  </span>
                ))
              : "0.00"}{" "}
          <ArrowUpRight size={21} />
        </Link>
        <p>逾期待收 · {hidden ? "••••" : sum.join(" · ") || "0.00"}</p>
        <div className="ph-stats">
          {metrics.map(([title, value, filter]) => (
            <Link key={title} to={messages + "&filter=" + filter}>
              <strong>{value}</strong>
              {title}
            </Link>
          ))}
        </div>
      </div>
      <div className="ph-grid">
        {quick.map(([name, href, I]) => (
          <Link key={href} to={href}>
            <i>
              <I />
            </i>
            {name}
          </Link>
        ))}
      </div>
    </>
  );
}
const closedOrders = new Set(["completed", "cancelled", "voided"]);
function Orders({ s }: { s: Source }) {
  const [term, set] = useState("");
  const [mineOnly, setMineOnly] = useState(false);
  const [status, setStatus] = useState("");
  const query = term.trim().toLowerCase();
  const matches = s.orders
    .filter(
      (o) =>
        (!s.allOrders || !mineOnly || o.mine) &&
        (!status || o.status === status) &&
        (o.name + " " + o.number).toLowerCase().includes(query),
    )
    .sort(
      (a, b) =>
        Number(closedOrders.has(a.status)) - Number(closedOrders.has(b.status)),
    );
  return (
    <>
      <div className="ph-heading">
        <h1>
          {s.allOrders ? "订单" : "我的订单"}{" "}
          <em aria-hidden>{matches.length}</em>
        </h1>
        <Link to="/orders">
          {s.allOrders ? "完整列表" : "全部订单"} <ChevronRight size={16} />
        </Link>
      </div>
      <div className="ph-order-filters">
        {s.allOrders && (
          <div role="group" aria-label="订单范围">
            <button
              type="button"
              aria-pressed={!mineOnly}
              onClick={() => setMineOnly(false)}
            >
              全部订单
            </button>
            <button
              type="button"
              aria-pressed={mineOnly}
              onClick={() => setMineOnly(true)}
            >
              我的订单
            </button>
          </div>
        )}
        <label>
          <select
            aria-label="订单状态"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">全部状态</option>
            {Object.keys(workflowStatusLabels.order).map((key) => (
              <option key={key} value={key}>
                {documentStatusLabel(key)}
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden size={16} />
        </label>
      </div>
      <label className="ph-search">
        <Search size={17} />
        <input
          aria-label="搜索订单"
          type="search"
          value={term}
          onChange={(e) => set(e.target.value)}
          placeholder="搜索订单名称、编号"
        />
      </label>
      {matches.map((o) => (
        <Link className="ph-order" key={o.id} to={"/orders/" + o.id}>
          <span>
            <b>{o.name}</b>
            <em>{documentStatusLabel(o.status)}</em>
          </span>
          <small>{o.number}</small>
          <span>
            {o.currency} {money(o.total)}
            <small>
              {["cancelled", "voided"].includes(o.status)
                ? ""
                : o.remaining > 0
                  ? "待收 " + money(o.remaining)
                  : "已结清"}
            </small>
          </span>
        </Link>
      ))}
      {!matches.length && <p className="ph-empty">暂无匹配的订单</p>}
    </>
  );
}
type Save = (s: Prefs) => Promise<void>;
function Profile({ s, save }: { s: Source; save: Save }) {
  const [device, setDevice] = useState<PushSubscription | null>(null);
  const [busy, setBusy] = useState(true),
    [hint, setHint] = useState("");
  const [prefs, edit] = useState(s.prefs);
  const change = (v: Partial<Prefs>) => {
    edit({ ...prefs, ...v });
    setHint("");
  };
  useEffect(() => {
    currentDevice()
      .then(setDevice)
      .catch(() => setHint("无法检测订阅状态，请稍后重试。"))
      .finally(() => setBusy(false));
  }, []);
  async function toggle(test = false) {
    setBusy(true);
    try {
      if (test && device) {
        await testDevice(device);
        setHint("已提交测试通知，请查看系统通知。");
      } else {
        const sub = await togglePush(device, s.publicKey!, s.uid!);
        setDevice(sub);
        setHint(sub ? "已开启，请发送一条测试通知。" : "已关闭本机通知。");
      }
    } catch {
      setHint(
        support() ||
          (test
            ? "未确认送达，请间隔一分钟再试。"
            : "订阅失败，请刷新后重试。"),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="ph-heading">
        <h1>我的</h1>
        <Link to="/settings">
          账号设置 <Settings2 size={17} />
        </Link>
      </div>
      <section className="ph-card">
        <h2>本机通知</h2>
        <p>
          {support() ||
            (device
              ? "已订阅这台设备"
              : "开启后可接收锁屏通知，默认隐藏客户与金额。")}
        </p>
        <div className="ph-actions">
          <button
            className="ph-primary"
            disabled={busy || !!support() || !s.publicKey}
            onClick={() => toggle()}
          >
            {device ? "关闭本机通知" : "开启本机通知"}
          </button>
          {device && (
            <button onClick={() => toggle(true)} disabled={busy}>
              发送测试通知
            </button>
          )}
        </div>
        {hint && <p role="status">{hint}</p>}
      </section>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await save(prefs);
            setHint("提醒设置已保存");
          } catch {
            setHint("保存失败，请重试");
          } finally {
            setBusy(false);
          }
        }}
      >
        <section className="ph-card">
          <h2>
            提醒时间 <small>北京时间</small>
          </h2>
          {(
            [
              ["hour", "业务提醒"],
              ["brief", "每日简报"],
              ["start", "免打扰开始"],
              ["end", "免打扰结束"],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                type="time"
                required
                value={prefs[key]}
                onChange={(e) => change({ [key]: e.target.value })}
              />
            </label>
          ))}
          <label>
            通知显示客户和金额
            <input
              type="checkbox"
              checked={prefs.details}
              onChange={(e) => change({ details: e.target.checked })}
            />
          </label>
          <p>开始和结束时间相同时不启用免打扰。手动任务按设定时间提醒。</p>
        </section>
        <section className="ph-card">
          <h2>推送类别</h2>
          {(Object.keys(labels) as Kind[]).map((k) => (
            <label key={k}>
              {labels[k]}
              <input
                type="checkbox"
                checked={!prefs.muted.includes(k)}
                onChange={(e) =>
                  change({
                    muted: e.target.checked
                      ? prefs.muted.filter((t) => t !== k)
                      : [...prefs.muted, k],
                  })
                }
              />
            </label>
          ))}
        </section>
        <button className="ph-primary" disabled={busy}>
          保存提醒设置
        </button>
        {hint && <p role="status">{hint}</p>}
      </form>
      <section className="ph-card">
        <Link to="/calendar/tasks">
          个人任务 <ChevronRight size={18} />
        </Link>
        <Link to="/?phone=classic">
          完整工作台 <ChevronRight size={18} />
        </Link>
      </section>
    </>
  );
}
type Change = (r: Row, state: State) => Promise<void>;
function Inbox({
  s,
  rows,
  now,
  home,
  change,
  mark,
}: {
  s: Source;
  rows: Row[];
  now: number;
  home: boolean;
  change: Change;
  mark: () => void;
}) {
  const { search } = useLocation();
  const [select, setSelect] = useState<Row>();
  const [custom, setCustom] = useState("");
  const filter = new URLSearchParams(search).get("filter") || "全部";
  const visible = rows.filter((r) =>
    home
      ? r.left <= 0 && !r.waiting
      : filter === "稍后"
        ? r.waiting
        : !r.waiting &&
          (filter === "全部" ||
            (filter === "逾期" && r.left < 0) ||
            section(r.kind) === filter ||
            (filter === "未读" && r.unread)),
  );
  const count = rows.filter((r) => r.unread).length;
  const close = () => {
    setSelect(undefined);
    setCustom("");
  };
  const act = (state: State) => {
    if (select) void change(select, state);
    close();
  };
  const snooze = (time: number) =>
    act({ seen: true, snooze: new Date(time).toISOString() });
  return (
    <>
      {home ? (
        <div className="ph-heading">
          <h2>
            今日与逾期 <em>{visible.length}</em>
          </h2>
          <Link to={messages}>
            查看全部 <ChevronRight size={16} />
          </Link>
        </div>
      ) : (
        <>
          <div className="ph-heading">
            <h1>消息中心</h1>
            <button disabled={!count} onClick={mark}>
              <CheckCheck size={17} /> 全部已读
            </button>
          </div>
          <div className="ph-filters">
            {categories.map((k) => (
              <Link
                key={k}
                aria-current={k === filter ? "page" : undefined}
                to={messages + "&filter=" + k}
              >
                {k}
                {k === "未读" && count ? " " + count : ""}
              </Link>
            ))}
          </div>
          {filter === "全部" && (
            <Link className="ph-brief" to="/calendar">
              <CalendarDays size={22} />
              <div>
                <b>每日工作简报</b>
                <p>
                  今日 {rows.filter((t) => t.left === 0).length} 项 · 逾期{" "}
                  {rows.filter((t) => t.left < 0).length} 项 · 未来 7 天{" "}
                  {rows.filter((t) => t.left > 0).length} 项
                </p>
              </div>
              <ChevronRight size={17} />
            </Link>
          )}
        </>
      )}
      {filter === "记录" ? (
        <div className="ph-card">
          <h2>近 30 天推送记录</h2>
          {s.history?.length ? (
            s.history
              .sort((a, b) => b.at.localeCompare(a.at))
              .map((h, i) => (
                <p key={i}>
                  {local(Date.parse(h.at)).replace("T", " ")} ·{" "}
                  {h.review ? reviewLabel : labels[h.kind]}
                </p>
              ))
          ) : (
            <p>暂无已发送的通知</p>
          )}
        </div>
      ) : (
        <div className="ph-list">
          {visible.slice(0, home ? 6 : undefined).map((r) => {
            const area = section(r.kind),
              I = icons[area] || Bell;
            return (
              <div className="ph-line" key={r.key}>
                <Link
                  to={pathFor(r)}
                  onClick={() => {
                    if (r.unread) void change(r, { seen: true, snooze: null });
                  }}
                >
                  <i data-area={area}>
                    <I size={21} />
                    {r.unread && <u />}
                  </i>
                  <div>
                    <strong>{r.title}</strong>
                    <small>{r.detail}</small>
                  </div>
                  <span className={r.urgent && !r.waiting ? "ph-hot" : ""}>
                    {r.when}
                  </span>
                </Link>
                <button
                  aria-label={r.title + " 提醒操作"}
                  onClick={() => setSelect(r)}
                >
                  <Ellipsis size={18} />
                </button>
              </div>
            );
          })}
          {!visible.length && (
            <div className="ph-empty">
              <CircleCheck size={28} />
              {home ? "今天暂无待处理事项" : "暂无相关提醒"}
            </div>
          )}
        </div>
      )}
      {select && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) close();
          }}
        >
          <DialogContent className="ph-sheet">
            <DialogTitle>{select.title}</DialogTitle>
            <DialogDescription>
              {select.detail} · {select.when}
            </DialogDescription>
            {select.count > 1 && (
              <div className="ph-children">
                {s.items
                  .filter(
                    (i) =>
                      i.kind === "factory" &&
                      i.parent &&
                      select.children.includes(i.id) &&
                      i.due,
                  )
                  .map((i) => (
                    <Link key={i.id} to={"/production/" + i.id}>
                      {i.number || i.title}
                      {!i.review &&
                        " · " +
                          local(Date.parse(factoryDate(i, now)!)).slice(
                            0,
                            10,
                          )}{" "}
                      <ChevronRight size={15} />
                    </Link>
                  ))}
              </div>
            )}
            <Link
              className="ph-primary"
              to={pathFor(select)}
              onClick={() => {
                void change(select, { seen: true, snooze: null });
                close();
              }}
            >
              查看详情
            </Link>
            <div className="ph-actions">
              {[10, 60, 1440].map((t) => (
                <button key={t} onClick={() => snooze(Date.now() + t * 60000)}>
                  {t === 10 ? "10 分钟后" : t === 60 ? "1 小时后" : "明天"}
                </button>
              ))}
            </div>
            <div className="ph-actions">
              <input
                type="datetime-local"
                aria-label="自定义提醒时间"
                value={custom}
                min={local(now + 60000)}
                onChange={(e) => setCustom(e.target.value)}
              />
              <button
                disabled={
                  !custom || Date.parse(custom + "+08:00") <= Date.now()
                }
                onClick={() => snooze(Date.parse(custom + "+08:00"))}
              >
                稍后提醒
              </button>
            </div>
            <button onClick={() => act({ seen: true, snooze: null })}>
              {select.waiting ? "取消稍后提醒" : "标为已读"}
            </button>
            {select.kind === "task" && (
              <button
                onClick={() => act({ done: true, seen: true, snooze: null })}
              >
                {select.repeat ? "完成本次提醒" : "完成任务"}
              </button>
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
function Dock({ count, tab }: { count: number; tab: string }) {
  const [show, open] = useState(false);
  const { pathname } = useLocation();
  const active = pathname.startsWith("/orders")
    ? "orders"
    : pathname === "/"
      ? tab
      : "";
  return (
    <>
      <nav className="ph-dock" aria-label="手机导航">
        {(
          [
            ["首页", "/", "home", House],
            ["订单", orders, "orders", ClipboardList],
            ["新建", "", "add", Plus],
            ["消息", messages, "messages", Bell],
            ["我的", mine, "me", CircleUserRound],
          ] as const
        ).map(([name, path, key, I]) =>
          key === "add" ? (
            <button key={name} onClick={() => open(true)}>
              <i>
                <Plus size={26} />
              </i>
              {name}
            </button>
          ) : (
            <Link
              key={name}
              aria-current={active === key ? "page" : undefined}
              to={path}
            >
              <I size={22} />
              {name}
              {key === "messages" && count > 0 && (
                <b>{count > 99 ? "99+" : count}</b>
              )}
            </Link>
          ),
        )}
      </nav>
      <Dialog open={show} onOpenChange={open}>
        <DialogContent className="ph-sheet">
          <DialogTitle>快捷新建</DialogTitle>
          <DialogDescription>选择要办理的事项</DialogDescription>
          <div className="ph-new">
            {creates.map(([name, path, I]) => (
              <Link key={name} to={path} onClick={() => open(false)}>
                <I size={23} />
                {name}
              </Link>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
export function PhoneView({
  s,
  now,
  change,
  save,
  mark,
  children,
  refresh,
}: {
  s: Source | undefined;
  now: number;
  change: Change;
  save: Save;
  mark: () => void;
  children: ReactNode;
  refresh: () => void;
}) {
  const { pathname, search } = useLocation();
  const tab = new URLSearchParams(search).get("phone") || "home";
  const ready = !!s;
  const rows = s ? agenda(s, now) : [],
    count = rows.filter((r) => r.unread).length;
  const main = pathname === "/" && tab !== "classic";
  useEffect(() => {
    if (ready && navigator.setAppBadge)
      void navigator.setAppBadge(count).catch(() => {});
  }, [count, ready]);
  return (
    <>
      <div className="ph-bar">
        {main ? (
          <Link to="/">
            ROMIKU <small>CRM</small>
          </Link>
        ) : (
          <Link to="/">
            <ChevronLeft size={17} />
            工作台
          </Link>
        )}
        <button aria-label="刷新手机待办" onClick={refresh}>
          <RefreshCw size={17} />
        </button>
        <Link aria-label="查找客户或产品" to="/search">
          <Search size={21} />
        </Link>
      </div>
      {main && s ? (
        <div className="ph-page">
          {tab === "home" && <Today s={s} now={now} rows={rows} />}
          {tab === "orders" ? (
            <Orders s={s} />
          ) : tab === "me" ? (
            <Profile s={s} save={save} />
          ) : (
            <Inbox
              key={tab}
              home={tab === "home"}
              rows={rows}
              s={s}
              now={now}
              change={change}
              mark={mark}
            />
          )}
        </div>
      ) : (
        children
      )}
      <Dock count={count} tab={tab} />
    </>
  );
}
export default function PhoneFrame({
  children,
  keepEditorMounted = false,
}: {
  children: ReactNode;
  keepEditorMounted?: boolean;
}) {
  const { data: identity } = useGetIdentity();
  const cache = useQueryClient();
  const { pathname, search } = useLocation();
  const [notice, tell] = useState("");
  const [now, tick] = useState(Date.now);
  const key = ["romiku-phone", identity?.id];
  const db = getSupabaseClient();
  const query = useQuery({
    queryKey: key,
    enabled: identity?.id != null,
    queryFn: async () => {
      const { data, error } = await db.rpc("romiku_phone_source");
      if (error || !data) throw Error("提醒加载失败");
      return { ...data, prefs: preferences(data.prefs) } as Source;
    },
    refetchInterval: 60000,
    refetchOnWindowFocus: true,
    retry: 1,
    gcTime: 0,
  });
  const s = query.data;
  const previous = useRef<{ uid?: string; keys: Map<string, number> } | null>(
    null,
  );
  useEffect(() => {
    if (!s) return;
    const alerts = notificationBatch(s, now);
    // A later delivery hour can temporarily remove an already shown alert.
    const prior = previous.current;
    const sameUser = prior && prior.uid === s.uid;
    const keys = sameUser ? prior.keys : new Map<string, number>();
    for (const [key, at] of keys) if (now - at > 86400000) keys.delete(key);
    const fresh = alerts.filter((x) => !keys.has(x.key));
    if (
      sameUser &&
      fresh.length &&
      document.visibilityState === "visible" &&
      (!("Notification" in window) || Notification.permission !== "granted")
    ) {
      tell(
        fresh.length === 1
          ? fresh[0].title
          : "有 " + fresh.length + " 项新提醒",
      );
    }
    for (const x of alerts) keys.set(x.key, now);
    previous.current = { uid: s.uid, keys };
  }, [s, now]);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => tell(""), 3500);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (pathname === "/") window.scrollTo(0, 0);
  }, [pathname, search]);
  const refresh = () => {
    tick(Date.now());
    void query.refetch();
  };
  async function write(rows: Row[], state: State) {
    if (!s?.uid || !rows.length) return;
    try {
      if (
        state.done &&
        rows.length === 1 &&
        !rows[0].repeat &&
        rows[0].kind === "task"
      ) {
        const id = rows[0].href.split("/").pop();
        const { error, data } = await db
          .from("romiku_manual_tasks")
          .update({ completed_at: new Date().toISOString() })
          .eq("id", id)
          .eq("due_at", new Date(rows[0].at).toISOString())
          .is("completed_at", null)
          .select("id")
          .single();
        if (error || !data) throw Error();
        await cache.invalidateQueries({
          predicate: (q) =>
            [
              "romiku_manual_tasks",
              "romiku-calendar",
              "romiku-manual-tasks",
              "romiku-action-center",
            ].includes(String(q.queryKey[0])),
        });
      } else {
        const { error } = await db.from("romiku_phone_state").upsert(
          rows.map((r) => ({ user_id: s.uid, key: r.key, ...state })),
          { onConflict: "user_id,key", defaultToNull: false },
        );
        if (error) throw error;
      }
      refresh();
      if (state.done || state.snooze)
        tell(state.done ? "已完成" : "已设置稍后提醒");
    } catch {
      tell("未能更新，请刷新后重试。");
    }
  }
  const save: Save = async (prefs) => {
    const { error } = await db
      .from("romiku_phone_preferences")
      .upsert({ user_id: s?.uid, prefs });
    if (error) {
      tell("未能保存设置，请重试。");
      throw error;
    }
    refresh();
  };
  // A notification may open a form before its badge/agenda request finishes.
  // Keep the same React parent throughout so that arrival cannot erase input.
  if (!s && !keepEditorMounted)
    return (
      <>
        {pathname !== "/" || query.error ? (
          children
        ) : (
          <p role="status">正在整理待办…</p>
        )}
        {query.error && (
          <button className="ph-error" onClick={refresh}>
            <AlertCircle size={16} /> 提醒暂不可用，点击重试
          </button>
        )}
      </>
    );
  return (
    <>
      {notice && (
        <div className="ph-toast" role="status">
          {notice}
        </div>
      )}
      {query.error && (
        <button className="ph-error" onClick={refresh}>
          同步失败，点击重试
        </button>
      )}
      <PhoneView
        s={s}
        now={now}
        change={(r, v) => write([r], v)}
        save={save}
        refresh={refresh}
        mark={() =>
          void write(s ? agenda(s, now).filter((r) => r.unread) : [], {
            seen: true,
            snooze: null,
          })
        }
      >
        {children}
      </PhoneView>
    </>
  );
}
