import { useEffect, useState } from "react";
import { ArrowUpRight, ShieldCheck, ChevronRight, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { getSupabaseClient } from "@/components/atomic-crm/providers/supabase/supabase";
import {
  estimate,
  quantity,
  validBudget,
  type Budget,
  type Change,
} from "./apolloBudget";

async function budgetRequest(
  change?: Change,
  expected?: number,
): Promise<Budget> {
  if (
    import.meta.env.VITE_DEPLOYMENT_ENV !== "production" &&
    import.meta.env.VITE_DEPLOYMENT_ENV !== "preview"
  )
    throw Error();
  const { data, error } = await getSupabaseClient().rpc(
    import.meta.env.VITE_DEPLOYMENT_ENV === "production"
      ? "romiku_apollo_budget"
      : "romiku_preview_apollo_budget",
    change ? { ...change, expected } : { action: "read" },
  );
  if (error || !validBudget(data)) throw Error();
  return data;
}
function date(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}
const usage = "https://app.apollo.io/#/settings/credits/current";

export function ApolloCredits({ missing }: { missing: number }) {
  const [b, set] = useState<Budget>();
  const [open, show] = useState(false);
  const [unavailable, failed] = useState(false);
  const [version, retry] = useState(0);
  useEffect(() => {
    let alive = true;
    budgetRequest()
      .then((v) => {
        if (alive) set(v);
      })
      .catch(() => {
        if (alive) failed(true);
      });
    return () => {
      alive = false;
    };
  }, [version]);
  if (!b)
    return (
      <div className="text-sm text-slate-600">
        {unavailable ? (
          <>
            积分暂不可用，已暂停预留。
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                failed(false);
                retry((x) => x + 1);
              }}
            >
              重新读取
            </Button>
          </>
        ) : (
          "正在读取免费额度…"
        )}
      </div>
    );
  const plan = estimate(b, 0, 0);
  return (
    <Dialog open={open} onOpenChange={show}>
      <button
        type="button"
        aria-label="积分管理"
        onClick={() => show(true)}
        className="text-left flex items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 hover:border-indigo-400"
      >
        <span className="rounded-xl bg-white text-indigo-700 p-2">
          <Wallet size={19} />
        </span>
        <span className="flex-1">
          <span className="font-semibold text-indigo-950 text-sm">
            免费积分 · {plan.expired ? "待核对" : b.balance + " 分"}
          </span>
          <span className="block text-xs text-slate-600 mt-1">
            {plan.stale
              ? "请重新核对余额"
              : "已用 " +
                plan.used +
                " / 上限 " +
                b.cap +
                " · " +
                (plan.held
                  ? "已预留 " + plan.held
                  : "可安排 " + plan.left)}{" "}
            · 手动核对
          </span>
        </span>
        <span className="text-sm text-indigo-700 font-medium">积分管理</span>
        <ChevronRight size={15} />
      </button>
      <DialogContent className="wa-dialog apollo-budget sm:max-w-[510px] max-h-[90dvh] overflow-y-auto gap-3 p-4 sm:p-6">
        <DialogTitle>Apollo 积分管理</DialogTitle>
        <DialogDescription>
          仅用免费额度，CRM 不会自动扣分、购买积分或升级套餐。
        </DialogDescription>
        <Planner initial={b} missing={missing} update={set} />
      </DialogContent>
    </Dialog>
  );
}
function Planner({
  initial,
  missing,
  update,
}: {
  initial: Budget;
  missing: number;
  update: (b: Budget) => void;
}) {
  const [b, set] = useState(initial);
  const [view, go] = useState<"plan" | "check" | "limit" | "confirm">("plan");
  const [email, emails] = useState(String(missing)),
    [phone, phones] = useState("0");
  const [value, edit] = useState("");
  const [status, message] = useState("");
  const [busy, lock] = useState(false);
  const [blocked, block] = useState(false);
  const e = quantity(email),
    p = quantity(phone),
    n = quantity(value);
  const { used, held, expired, stale, left, cost, error } = estimate(b, e, p);
  const checking = view === "check";
  const max = checking ? (expired ? 75 : b.balance) : 75;
  const invalid =
    !Number.isFinite(n) ||
    n > max ||
    (!checking && held > 0 && n < used + held);
  async function save(change?: Change) {
    if (busy) return;
    lock(true);
    try {
      const next = await budgetRequest(change, b.revision);
      update(next);
      set(next);
      block(false);
      go("plan");
      edit("");
      emails("0");
      phones("0");
      message(
        change?.action === "reserve"
          ? "已预留，尚未扣分。请在 Apollo 核实实际用量后结算。"
          : change?.action === "limit"
            ? "已保存月上限。"
            : change
              ? "余额已核对，预留已清零。"
              : "已重新读取，请核对后再操作。",
      );
    } catch {
      block(true);
      go("plan");
      message("未能确认最新状态，请重新读取，避免重复预留。");
    } finally {
      lock(false);
    }
  }
  function navigate(page: typeof view) {
    message("");
    edit(page === "limit" ? String(b.cap) : "");
    go(page);
  }
  return (
    <div className="space-y-3 text-sm">
      <section className="rounded-2xl px-4 py-4 text-white bg-gradient-to-br from-[#202046] via-[#363375] to-[#5544b1] space-y-3 tabular-nums">
        <div className="flex justify-between items-center text-xs text-indigo-100">
          <span>上次核对余额 · {date(b.checked)}</span>
          <span className="flex gap-1 items-center">
            <ShieldCheck size={14} />
            免费版
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 items-end">
          <div>
            <span className="text-3xl font-semibold">
              {expired ? "待核对" : b.balance}
            </span>{" "}
            <span className="text-indigo-100 text-xs">/ {b.total} 分</span>
          </div>
          <div className="border-l border-white/25 pl-4">
            <span className="text-xs text-indigo-100">本期可安排</span>
            <div className="text-xl font-semibold">
              {stale ? "待核对" : left + " 分"}
            </div>
          </div>
        </div>
        <div className="h-1.5 rounded-full flex overflow-hidden bg-white/15">
          <div
            className="bg-[#74efd5]"
            style={{
              width: (b.cap ? Math.min(100, (used / b.cap) * 100) : 0) + "%",
            }}
          />
          <div
            className="bg-amber-300"
            style={{ width: (b.cap ? (held / b.cap) * 100 : 0) + "%" }}
          />
        </div>
        <div className="flex flex-wrap justify-between text-xs gap-1">
          <span>
            已用 {used} · 预留 {held} · 月上限 {b.cap}
          </span>
          <span>{expired ? "已跨账期" : date(b.renews) + " 刷新"}</span>
        </div>
      </section>
      {status && (
        <p
          className="rounded-lg bg-indigo-50 p-2 text-indigo-900 text-sm"
          role="status"
        >
          {status}
        </p>
      )}
      {blocked ? (
        <Button disabled={busy} onClick={() => void save()}>
          重新读取
        </Button>
      ) : (
        <>
          {view === "plan" && (
            <>
              <div className="flex justify-between gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => navigate("limit")}
                >
                  调整月上限
                </Button>
                <Button
                  size="sm"
                  variant={held || stale ? "default" : "outline"}
                  disabled={busy}
                  onClick={() => navigate("check")}
                >
                  {held ? "核对余额并结算" : "核对余额"}
                </Button>
              </div>
              {held > 0 ? (
                <div className="rounded-xl bg-amber-50 p-3 space-y-2 text-amber-950">
                  <p className="font-semibold">
                    待结算 · 邮箱 {b.emails} 个，电话 {b.phones} 个
                  </p>
                  <p>
                    本次最多用 {held} 分。仅在 Apollo 确认仍为免费版且费用为 $0
                    时手动解锁。如未操作，请按未变化的实际余额结算。
                  </p>
                  <a
                    href="https://app.apollo.io/#/people"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center underline"
                  >
                    前往 Apollo <ArrowUpRight size={14} />
                  </a>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      {
                        label: "工作邮箱",
                        rate: 1,
                        val: email,
                        assign: emails,
                      },
                      {
                        label: "电话号码",
                        rate: 8,
                        val: phone,
                        assign: phones,
                      },
                    ].map((x) => (
                      <label
                        key={x.label}
                        className="min-w-0 space-y-1.5 block"
                      >
                        <span className="font-medium">
                          {x.label}{" "}
                          <span className="text-xs text-slate-500">
                            {x.rate} 分/个
                          </span>
                        </span>
                        <Input
                          aria-label={x.label}
                          inputMode="numeric"
                          value={x.val}
                          onChange={(ev) => x.assign(ev.target.value)}
                          maxLength={3}
                          onFocus={(ev) => ev.target.select()}
                          className="text-base tabular-nums"
                        />
                      </label>
                    ))}
                  </div>
                  <p className="text-xs text-slate-500">
                    当前 {missing} 家有候选人但缺邮箱，默认每家估算 1
                    个。电话不代表 WhatsApp。
                  </p>
                  <div
                    className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1"
                    aria-live="polite"
                  >
                    <div className="flex justify-between items-center">
                      <span>预计最多消耗</span>
                      <span className="text-lg text-indigo-700 font-semibold">
                        {Number.isFinite(cost) ? cost : "—"} 分
                      </span>
                    </div>
                    {error ? (
                      <p className="text-xs text-amber-800">{error}</p>
                    ) : (
                      <p className="text-xs text-slate-600">
                        预计余额 {b.balance - cost} 分 · 预留后可安排{" "}
                        {left - cost} 分
                      </p>
                    )}
                  </div>
                  <Button
                    className="w-full"
                    disabled={!!error || busy}
                    onClick={() => navigate("confirm")}
                  >
                    核对本次用量
                  </Button>
                </>
              )}
              <p className="text-xs text-slate-500">
                按 Apollo 账期统计，北京时间。余额需手动核对，超过 24
                小时会暂停新预留。Apollo 官网的独立操作不受此上限控制。
              </p>
            </>
          )}
          {view === "confirm" && (
            <div className="space-y-3">
              <h3 className="font-semibold text-base">
                确认预留 {cost} 个免费积分？
              </h3>
              <p>
                邮箱 {e} × 1 分，电话 {p} × 8 分。确认后本期还能安排{" "}
                {left - cost} 分。
              </p>
              <p className="text-xs text-slate-600">
                只在 CRM 登记预算，不会向 Apollo
                发送解锁请求。实际解锁需你在官网确认。若费用不为
                $0，请停止操作。
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => navigate("plan")}
                >
                  取消
                </Button>
                <Button
                  className="flex-1"
                  disabled={busy || !!error}
                  onClick={() =>
                    void save({
                      action: "reserve",
                      email_count: e,
                      phone_count: p,
                      confirmed: true,
                    })
                  }
                >
                  确认预留 {cost} 分
                </Button>
              </div>
            </div>
          )}
          {(checking || view === "limit") && (
            <div className="space-y-3">
              <label className="block space-y-2">
                <span className="font-semibold">
                  {checking ? "Apollo 当前免费余额" : "每月使用上限"}
                </span>
                <Input
                  aria-label={checking ? "实际余额" : "每月使用上限"}
                  inputMode="numeric"
                  maxLength={3}
                  value={value}
                  placeholder={"0 – " + max}
                  onChange={(ev) => edit(ev.target.value)}
                />
              </label>
              {checking ? (
                <>
                  <a
                    href={usage}
                    className="text-indigo-700 inline-flex items-center"
                    target="_blank"
                    rel="noreferrer"
                  >
                    查看 Apollo 用量 <ArrowUpRight size={15} />
                  </a>
                  <p className="text-xs text-slate-600">
                    {expired
                      ? "新账期按基础额度 75 分计算，请排除额外赠分。"
                      : "填写实际剩余积分，未操作时填原余额。"}
                    核对后将清除预留。若已改用付费套餐，请停止操作。
                  </p>
                </>
              ) : (
                <p className="text-xs text-slate-600">
                  每月最多 75 分，赠送积分不提高上限。设为 0 可暂停新预留。
                </p>
              )}
              {invalid && value && (
                <p role="alert" className="text-amber-800">
                  请输入 0 到 {max} 的整数，已有预留时上限须覆盖已用和预留。
                </p>
              )}
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => navigate("plan")}
                >
                  取消
                </Button>
                <Button
                  className="flex-1"
                  disabled={busy || invalid}
                  onClick={() =>
                    void save(
                      checking
                        ? { action: "reconcile", amount: n, confirmed: true }
                        : { action: "limit", amount: n },
                    )
                  }
                >
                  {checking ? "已核实免费版，更新余额" : "保存上限"}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
