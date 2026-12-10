import { Link } from "react-router";
import {
  daysBetween,
  shanghaiDay,
  shanghaiToday,
} from "../shared/displayFormat";
import { sourceHref, type SourceEvent } from "./aggregation";
import { eventKind } from "./eventKinds";

const MAX_ROWS = 30;

/** Overdue items and today's items, oldest first. */
export function agendaItems(events: SourceEvent[], today: string) {
  return events
    .map((event) => ({ event, day: shanghaiDay(event.due_at) }))
    .filter((item): item is { event: SourceEvent; day: string } =>
      Boolean(item.day && item.day <= today),
    )
    .sort((a, b) => a.day.localeCompare(b.day));
}

/** Left-hand list next to the calendar: what needs doing today. */
export function TodayAgenda({
  events,
  today = shanghaiToday(),
}: {
  events: SourceEvent[];
  today?: string;
}) {
  const items = agendaItems(events, today);
  return (
    <section
      aria-label="今天和逾期"
      className="space-y-2 rounded-xl border bg-card p-4"
    >
      <h2 className="text-base font-semibold">
        今天和逾期 <span className="text-muted-foreground">{items.length}</span>
      </h2>
      {items.length === 0 && (
        <p className="text-sm text-muted-foreground">今天没有要处理的事。</p>
      )}
      <ul className="space-y-2">
        {items.slice(0, MAX_ROWS).map(({ event, day }) => {
          const late = daysBetween(day, today);
          return (
            <li key={event.id} className="text-sm">
              <Link
                className="font-medium text-foreground hover:text-primary"
                to={sourceHref(event.source_table, event.source_id)}
              >
                {eventKind(event.event_type).label} · {event.title}
              </Link>
              <span
                className={`block text-xs ${late > 0 ? "text-[#c62828]" : "text-muted-foreground"}`}
              >
                {late > 0 ? `逾期 ${late} 天` : "今天"}
              </span>
            </li>
          );
        })}
      </ul>
      {items.length > MAX_ROWS && (
        <p className="text-xs text-muted-foreground">
          还有 {items.length - MAX_ROWS} 项，在日历里查看。
        </p>
      )}
    </section>
  );
}
