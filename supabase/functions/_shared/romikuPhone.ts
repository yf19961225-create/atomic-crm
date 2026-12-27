// Shared by the authenticated mobile UI and scheduled push worker. Shanghai business time.
export const labels = {
  deposit: "定金",
  balance: "尾款",
  collection: "收款跟进",
  factory: "工厂交期",
  anomaly: "生产异常",
  delivery: "订单交付",
  packing: "装箱发货",
  quote: "报价跟进",
  pi: "PI 跟进",
  customer: "客户跟进",
  task: "个人任务",
  digest: "每日简报",
};
export type Kind = keyof typeof labels;
export type Prefs = {
  muted: Kind[];
  brief: string;
  start: string;
  end: string;
  details: boolean;
  hour: string;
};
export const defaults: Prefs = {
  muted: [],
  brief: "08:30",
  start: "21:00",
  end: "08:00",
  details: false,
  hour: "09:00",
};
export type Entry = {
  kind: Kind;
  id: string;
  title: string;
  due: string | null;
  amount?: number;
  currency?: string;
  days?: number;
  delivery?: string;
  parent?: string;
  factoryDue?: string | null;
  review?: boolean;
  number?: string;
  early?: number;
  repeat?: string;
  urgent?: boolean;
};
export type State = { seen?: boolean; done?: boolean; snooze?: string | null };
export type Order = {
  mine?: boolean;
  id: string;
  number: string;
  name: string;
  currency: string;
  total: number;
  remaining: number;
  status: string;
};
export type Source = {
  items: Entry[];
  prefs: Prefs;
  states: Record<string, State>;
  orders: Order[];
  allOrders?: boolean;
  publicKey?: string;
  uid?: string;
  history?: { kind: Kind; at: string; review?: boolean }[];
};
const DAY = 86400000,
  H = 3600000,
  offset = 8 * H;
export const local = (t: number) =>
  new Date(t + offset).toISOString().slice(0, 16);
const dayOf = (t: number) => local(t).slice(0, 10);
const stamp = (day: string, clock: string) =>
  Date.parse(day + "T" + clock + ":00+08:00");
const time = (s: string) =>
  s.length === 10 ? stamp(s, "00:00") : Date.parse(s);
export const money = (v: number) =>
  Number(v).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export function nextOccurrence(first: number, repeat: string, at: number) {
  if (at <= first) return first;
  const step = repeat === "day" ? DAY : repeat === "week" ? 7 * DAY : 0;
  if (step) return first + Math.floor((at - first) / step) * step;
  if (repeat !== "month") return first;
  const d = new Date(first + offset),
    n = new Date(at + offset);
  const inMonth = (m: number) => {
    const last = new Date(Date.UTC(n.getUTCFullYear(), m + 1, 0)).getUTCDate();
    const out = new Date(d);
    out.setUTCFullYear(n.getUTCFullYear(), m, Math.min(last, d.getUTCDate()));
    return out.getTime() - offset;
  };
  const x = inMonth(n.getUTCMonth());
  return x > at ? inMonth(n.getUTCMonth() - 1) : x;
}
export function validEndpoint(value: string) {
  try {
    const u = new URL(value);
    return (
      u.protocol === "https:" &&
      !u.port &&
      !u.username &&
      !u.password &&
      !u.hash &&
      u.pathname.length > 1 &&
      (u.hostname === "web.push.apple.com" ||
        u.hostname === "updates.push.services.mozilla.com" ||
        (u.hostname === "fcm.googleapis.com" &&
          u.pathname.startsWith("/fcm/send/")))
    );
  } catch {
    return false;
  }
}
const pages = {
  deposit: "orders/",
  balance: "orders/",
  collection: "orders/",
  factory: "production/",
  anomaly: "production/",
  delivery: "orders/",
  packing: "packing-shipping/",
  quote: "quotes/",
  pi: "pi/",
  customer: "outbound-development?record=",
  task: "calendar/tasks/",
  digest: "?phone=messages",
};
export function section(k: Kind) {
  if (["balance", "deposit", "collection"].includes(k)) return "收款";
  if (["factory", "anomaly"].includes(k)) return "生产";
  if (["packing", "delivery"].includes(k)) return "发货";
  if (k === "task") return "任务";
  if (k === "digest") return "简报";
  return "跟进";
}
const leads = (kind: Kind) =>
  kind === "delivery"
    ? [7, 3, 1, 0]
    : kind === "factory"
      ? [3, 1, 0]
      : kind === "balance"
        ? [3, 0]
        : [0];
// Older clients used the exact business hour as part of a milestone.
// Keep their states and delivery records readable without rewriting history.
export function occurrenceKey(key: string) {
  const match =
    /^(\w+):([^:]+(?::\d{4}-\d{2}-\d{2})?):(\d+):(\d{13})((?::(?:late|later):.+)?)$/.exec(
      key,
    );
  if (
    !match ||
    ![
      "deposit",
      "balance",
      "collection",
      "factory",
      "delivery",
      "packing",
    ].includes(match[1])
  )
    return key;
  const [, kind, subject, at, fire, suffix] = match;
  // A grouped factory notice is tied to the parent's day, not whichever
  // child happened to appear first before a partial receipt.
  const due =
    kind === "factory" && subject.includes(":") ? subject.split(":")[1] : at;
  return [kind, subject, due, dayOf(Number(fire))].join(":") + suffix;
}
export const reviewLabel = "核实生产子单状态";
// A prior follow-up can be earlier than the confirmed factory deadline.
export function factoryDate(item: Entry, now: number) {
  const at = item.factoryDue ? time(item.factoryDue) : NaN;
  return Number.isFinite(at) && dayOf(at) <= dayOf(now)
    ? item.factoryDue
    : item.due;
}
export function agenda(s: Source, now: number) {
  const states = new Map<string, State>();
  for (const [key, state] of Object.entries(s.states)) {
    const k = occurrenceKey(key);
    const prior = states.get(k);
    if (!prior || (!prior.done && (state.done || k === key)))
      states.set(k, state);
  }
  const today = dayOf(now);
  const groups = new Map<
    string,
    {
      item: Entry;
      at: number;
      day: string;
      left: number;
      fire: number;
      ids: string[];
      factoryDeadline: boolean;
    }
  >();
  for (const item of s.items) {
    const { kind, id, amount } = item;
    if (!Object.hasOwn(labels, kind) || kind === "digest") continue;
    if (section(kind) === "收款" && !(Number(amount) > 0)) continue;
    const due = kind === "factory" ? factoryDate(item, now) : item.due;
    let at = due ? time(due) : NaN;
    if (kind === "balance" && item.days) {
      if (!item.delivery) continue;
      at = time(item.delivery) + Number(item.days) * DAY;
    }
    if (!Number.isFinite(at)) continue;
    const early = kind === "task" ? (Number(item.early) || 0) * 60000 : 0;
    if (item.repeat) at = nextOccurrence(at, item.repeat, now + early);
    const day = dayOf(at);
    const left = Math.round(
      (stamp(day, "00:00") - stamp(today, "00:00")) / DAY,
    );
    const lead = leads(kind)
      .filter((v) => v >= left)
      .at(-1);
    const timed =
      item.review ||
      ["task", "customer", "quote", "pi", "anomaly"].includes(kind);
    const fire = timed
      ? at - early
      : stamp(day, s.prefs.hour) - (lead ?? 0) * DAY;
    if (left > 7 && fire > now) continue;
    const key = item.review
      ? "review:" + (item.parent || id)
      : kind +
        ":" +
        (kind === "factory" && item.parent ? item.parent + ":" + day : id);
    const old = groups.get(key);
    const ids = old?.ids ?? [];
    ids.push(id + "@" + at);
    const factoryDeadline =
      kind === "factory" &&
      !item.review &&
      (item.factoryDue === undefined || due === item.factoryDue);
    if (old && old.fire <= fire && (old.factoryDeadline || !factoryDeadline))
      continue;
    groups.set(key, { item, at, day, left, fire, ids, factoryDeadline });
  }
  return Array.from(groups, ([group, r]) => {
    const { item, at, day, left, fire, ids } = r;
    const { kind, id } = item;
    const key = occurrenceKey(group + ":" + at + ":" + fire);
    const state = states.get(key) || {};
    const snooze = state.snooze ? Date.parse(state.snooze) : 0;
    const waiting = snooze > now;
    const upcoming = !snooze && fire > now;
    const when =
      left < 0
        ? "逾期 " + -left + " 天"
        : left === 0
          ? "今天"
          : left === 1
            ? "明天"
            : day.slice(5).replace("-", "/");
    const clock = ["task", "quote", "pi", "customer"].includes(kind)
      ? " " + local(at).slice(11)
      : "";
    const detail = [
      item.review ? reviewLabel : labels[kind],
      ids.length > 1 ? ids.length + " 个子单" : null,
      item.currency && item.amount
        ? item.currency + " " + money(item.amount)
        : null,
    ]
      .filter(Boolean)
      .join(" · ");
    return {
      key,
      kind,
      review: item.review,
      factoryDeadline: r.factoryDeadline,
      title: item.title,
      day,
      at,
      left: item.review ? 0 : left,
      fire,
      count: ids.length,
      children: ids.map((i) => i.split("@")[0]),
      urgent: left < 0 || kind === "anomaly" || item.urgent,
      when: waiting
        ? local(snooze).slice(5).replace("T", " ")
        : item.review
          ? "待核实"
          : when + clock,
      detail,
      href: "/" + pages[kind] + encodeURIComponent(id),
      waiting,
      upcoming,
      unread: (!state.seen || snooze > 0) && !waiting && !upcoming,
      done: state.done,
      snooze,
      repeat: item.repeat,
    };
  })
    .filter((x) => !x.done)
    .sort(
      (a, b) =>
        Number(a.waiting) - Number(b.waiting) ||
        Number(a.upcoming) - Number(b.upcoming) ||
        Number(!!b.urgent) - Number(!!a.urgent) ||
        a.at - b.at,
    );
}
export type Row = ReturnType<typeof agenda>[number];
export type Push = {
  key: string;
  kind: Kind;
  title: string;
  body: string;
  href: string;
  badge: number;
};
export function notificationBatch(s: Source, now: number): Push[] {
  const { muted, start, end, details, brief } = s.prefs;
  const clock = local(now).slice(11),
    today = dayOf(now);
  if (
    start !== end &&
    (start < end
      ? clock >= start && clock < end
      : clock >= start || clock < end)
  )
    return [];
  const rows = agenda(s, now);
  const badge = rows.filter((t) => t.unread).length;
  const result: Push[] = [];
  const due = rows.filter(
    (t) => !t.upcoming && !t.waiting && !muted.includes(t.kind),
  );
  for (const r of due) {
    const again = r.snooze > 0 && now - r.snooze < DAY;
    const late =
      r.left < 0 &&
      (r.factoryDeadline || ["deposit", "balance"].includes(r.kind)) &&
      [1, 3, 7].includes(-r.left) &&
      clock >= s.prefs.hour;
    if (!again && !late && (!r.unread || now - r.fire >= DAY)) continue;
    if (again && (now - r.snooze >= DAY || !r.unread)) continue;

    result.push({
      key:
        r.key + (again ? ":later:" + r.snooze : late ? ":late:" + today : ""),
      kind: r.kind,
      title: r.review ? reviewLabel : labels[r.kind] + "提醒",
      body: details
        ? r.title + " · " + r.detail + " · " + r.when
        : "有一项待办需要处理，点按查看",
      href: r.href + (section(r.kind) === "收款" ? "?tab=payments" : ""),
      badge,
    });
  }
  if (
    !muted.includes("digest") &&
    clock >= brief &&
    now - stamp(today, brief) < 6 * H
  ) {
    const daily = rows.filter(
      (x) => !x.review && x.left <= 0 && !x.waiting && !muted.includes(x.kind),
    );
    const parts = ["收款", "生产", "发货", "跟进", "任务"]
      .map((k) => [k, daily.filter((x) => section(x.kind) === k).length])
      .filter((x) => x[1])
      .map(([k, n]) => k + " " + n);
    result.push({
      key: "digest:" + today,
      kind: "digest",
      title: "每日工作简报",
      body: details
        ? parts.join(" · ") || "今天暂无待办"
        : "今天有 " + daily.length + " 项待办，点按查看",
      href: "/?phone=messages",
      badge,
    });
  }
  return result;
}
export function preferences(raw: Partial<Prefs> | null): Prefs {
  const safe = { ...defaults };
  for (const k of ["hour", "brief", "start", "end"] as const) {
    const v = raw?.[k];
    if (v && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)) safe[k] = v;
  }
  safe.details = raw?.details === true;
  safe.muted = Array.isArray(raw?.muted)
    ? raw.muted.filter((k) => Object.hasOwn(labels, k))
    : [];
  return safe;
}
