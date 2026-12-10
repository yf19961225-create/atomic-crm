import { expect, it } from "vitest";
import { agendaItems } from "./TodayAgenda";
import type { SourceEvent } from "./aggregation";

const event = (id: string, due_at: string | null): SourceEvent => ({
  id,
  event_type: "manual_task",
  source_table: "romiku_manual_tasks",
  source_id: id,
  title: id,
  due_at,
  status: "pending",
});

it("lists overdue and today's items oldest first, leaving future ones out", () => {
  const items = agendaItems(
    [
      event("today", "2026-12-10T02:00:00Z"),
      event("future", "2026-12-12T02:00:00Z"),
      event("late", "2026-12-07T02:00:00Z"),
      event("undated", null),
    ],
    "2026-12-10",
  );
  expect(items.map((item) => item.event.id)).toEqual(["late", "today"]);
});
