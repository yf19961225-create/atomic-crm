import { useIsMobile } from "@/hooks/use-mobile";
import { useMemo } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useDataProvider } from "ra-core";
import { useQuery } from "@tanstack/react-query";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin, {
  type DateClickArg,
} from "@fullcalendar/interaction";
import type { CalendarOptions, EventInput } from "@fullcalendar/core";
import zhCnLocale from "@fullcalendar/core/locales/zh-cn";
import { Button } from "@/components/ui/button";
import { readRelated } from "../outbound/workflow";
import { OwnerFilter, useOwnerFilter } from "./OwnerFilter";
import { calendarEvents, sourceHref, type SourceEvent } from "./aggregation";
import { eventKind, eventKinds, toneColors } from "./eventKinds";
import { TodayAgenda } from "./TodayAgenda";

export const calendarOptions: Pick<
  CalendarOptions,
  | "plugins"
  | "initialView"
  | "firstDay"
  | "headerToolbar"
  | "dayMaxEvents"
  | "locale"
  | "locales"
> = {
  plugins: [dayGridPlugin, timeGridPlugin, interactionPlugin],
  initialView: "dayGridMonth",
  firstDay: 1,
  headerToolbar: {
    left: "prev,next today",
    center: "title",
    right: "dayGridMonth,timeGridWeek,timeGridDay",
  },
  dayMaxEvents: true,
  locale: "zh-cn",
  locales: [zhCnLocale],
};

export function calendarEventInput(event: SourceEvent): EventInput {
  const kind = eventKind(event.event_type);
  const colors = toneColors[kind.tone] ?? toneColors.neutral;
  return {
    id: String(event.id),
    title: event.title,
    backgroundColor: colors.background,
    borderColor: colors.border,
    textColor: colors.text,
    start: event.due_at || undefined,
    allDay: Boolean(event.all_day),
    url: sourceHref(event.source_table, event.source_id),
    extendedProps: {
      sourceType: event.source_table,
      eventType: event.event_type,
    },
  };
}

function localDateTime(date: Date) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

export function RomikuCalendar() {
  const mobile = useIsMobile();
  const provider = useDataProvider();
  const navigate = useNavigate();
  const owner = useOwnerFilter();
  const [params, setParams] = useSearchParams();
  const requestedType = params.get("type");
  const type =
    requestedType === "romiku_website_inquiries" ? "" : requestedType || "";
  const setType = (next: string) =>
    setParams(
      (current) => {
        const copy = new URLSearchParams(current);
        if (next) copy.set("type", next);
        else copy.delete("type");
        return copy;
      },
      { replace: true },
    );
  const query = useQuery({
    queryKey: ["romiku-calendar"],
    queryFn: async () =>
      (await readRelated(provider, "romiku_calendar", {})) as SourceEvent[],
    refetchOnMount: "always",
    refetchInterval: 60000,
  });
  const events = useMemo(
    () =>
      calendarEvents(query.data || [], owner.effectiveOwner, "", "")
        .filter((event) => !type || event.source_table === type)
        .map(calendarEventInput),
    [query.data, owner.effectiveOwner, type],
  );
  const dateClick = (arg: DateClickArg) =>
    navigate(
      `/calendar/tasks/new?due=${encodeURIComponent(localDateTime(arg.date))}`,
    );
  return (
    <section className="ds-page ds-calendar space-y-4">
      <div className="ds-page-heading flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold">日历</h1>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link to="/calendar/tasks">手动任务</Link>
          </Button>
          <Button asChild>
            <Link to="/calendar/tasks/new">新建手动任务</Link>
          </Button>
          <Button variant="outline" onClick={() => query.refetch()}>
            刷新
          </Button>
        </div>
      </div>
      <div className="ds-calendar-filters">
        <OwnerFilter state={owner} />
        <label className="inline-flex items-center gap-2">
          来源类型
          <select
            aria-label="来源类型"
            className="rounded border p-2"
            value={type}
            onChange={(event) => setType(event.target.value)}
          >
            <option value="">全部来源</option>
            {[
              ["romiku_outbound_companies", "外贸开发"],
              ["romiku_quotes", "报价单"],
              ["romiku_pis", "形式发票"],
              ["romiku_orders", "订单"],
              ["romiku_production_orders", "生产"],
              ["romiku_packing_lists", "装箱"],
              ["romiku_manual_tasks", "手动任务"],
            ].map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {query.isPending && <p>正在加载日历…</p>}
      {query.error && (
        <p role="alert">
          无法加载日历。 <button onClick={() => query.refetch()}>重试</button>
        </p>
      )}
      <div
        aria-label="颜色说明"
        className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"
      >
        {[...new Set(Object.values(eventKinds).map((kind) => kind.tone))].map(
          (tone) => (
            <span key={tone} className="inline-flex items-center gap-1.5">
              <i
                aria-hidden="true"
                className="inline-block size-2.5 rounded-sm"
                style={{ background: toneColors[tone].border }}
              />
              {Object.values(eventKinds)
                .filter((kind) => kind.tone === tone)
                .map((kind) => kind.label)
                .join(" / ")}
            </span>
          ),
        )}
      </div>
      {query.data && (
        <div className="grid items-start gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
          <TodayAgenda
            events={calendarEvents(query.data, owner.effectiveOwner, "", "")}
          />
          <div className="min-w-0">
            <FullCalendar
              {...calendarOptions}
              height={mobile ? 530 : undefined}
              events={events}
              dateClick={dateClick}
              eventClick={(info) => {
                info.jsEvent.preventDefault();
                const event = query.data?.find(
                  (item) => String(item.id) === info.event.id,
                );
                if (event)
                  navigate(sourceHref(event.source_table, event.source_id));
              }}
              eventContent={(arg) => (
                <span
                  title={eventKind(arg.event.extendedProps.eventType).label}
                >
                  {arg.timeText ? `${arg.timeText} ` : ""}
                  {arg.event.title}
                </span>
              )}
            />
          </div>
        </div>
      )}
      {query.data && (
        <p className="text-sm text-muted-foreground">
          共 {events.length}{" "}
          项日程。点击空白日期新建任务，点击任务打开来源记录。
        </p>
      )}
    </section>
  );
}
