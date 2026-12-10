import { useQuery } from "@tanstack/react-query";
import { useDataProvider } from "ra-core";
import {
  daysBetween,
  shanghaiDay,
  shanghaiToday,
} from "../shared/displayFormat";

const ongoing = '("pending_send","scheduled")';
const shanghaiStart = (day: string) => `${day}T00:00:00+08:00`;
const addDays = (day: string, days: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

/** Production order counts shown above the production list. */
export function ProductionKpis({
  today = shanghaiToday(),
}: {
  today?: string;
}) {
  const provider = useDataProvider();
  const counts = useQuery({
    queryKey: ["production-kpis", today],
    retry: false,
    queryFn: async () => {
      const count = async (filter: Record<string, unknown>) =>
        (
          await provider.getList("romiku_production_orders", {
            filter,
            pagination: { page: 1, perPage: 1 },
            sort: { field: "id", order: "ASC" },
          })
        ).total ?? 0;
      const [pending, scheduled, overdue, dueSoon] = await Promise.all([
        count({ status: "pending_send" }),
        count({ status: "scheduled" }),
        count({
          "status@in": ongoing,
          "factory_due_at@lt": shanghaiStart(today),
        }),
        count({
          "status@in": ongoing,
          "factory_due_at@gte": shanghaiStart(today),
          "factory_due_at@lt": shanghaiStart(addDays(today, 8)),
        }),
      ]);
      return { pending, scheduled, overdue, dueSoon };
    },
  });
  const tiles: Array<[string, number | undefined, boolean]> = [
    ["待发送工厂", counts.data?.pending, false],
    ["已排产", counts.data?.scheduled, false],
    ["7 天内到期", counts.data?.dueSoon, false],
    ["已延误", counts.data?.overdue, true],
  ];
  return (
    <div
      aria-label="生产概况"
      className="grid grid-cols-2 gap-3 md:grid-cols-4"
    >
      {tiles.map(([label, value, danger]) => (
        <div key={label} className="rounded-xl border bg-card px-4 py-3">
          <div className="text-xs text-muted-foreground">{label}</div>
          <div
            className={`text-2xl font-semibold tabular-nums ${danger && value ? "text-[#c62828]" : ""}`}
          >
            {value ?? "—"}
          </div>
        </div>
      ))}
    </div>
  );
}

/** "延误 N 天" / "还剩 N 天" next to a factory due date of an open order. */
export function ProductionDueHint({
  due,
  status,
  today = shanghaiToday(),
}: {
  due: unknown;
  status: unknown;
  today?: string;
}) {
  const day = shanghaiDay(due);
  if (!day || status === "received" || status === "cancelled") return null;
  const left = daysBetween(today, day);
  if (left < 0)
    return (
      <span className="ds-tag" data-tone="danger">
        延误 {-left} 天
      </span>
    );
  return (
    <span className="ds-tag" data-tone={left <= 3 ? "warn" : undefined}>
      {left === 0 ? "今天到期" : `还剩 ${left} 天`}
    </span>
  );
}
