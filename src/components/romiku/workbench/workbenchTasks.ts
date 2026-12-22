import { workbenchRpc, type Feed, type WorkItem } from "./workbenchApi";

// The shared API returns a mixed, server-ordered feed (100 rows per call).
// Exclude the retired source before counting and slicing into display pages.
// Keep quotes, orders and manual tasks even if they originated from a lead.
export async function workbenchTasks(
  tab: string,
  search = "",
  kind = "",
  status = "",
) {
  const rows: WorkItem[] = [];
  let offset = 0;
  const limit = 100;
  for (;;) {
    const feed = await workbenchRpc<Feed>("romiku_workbench_feed", {
      p_tab: tab,
      p_search: search,
      p_kind: kind,
      p_status: status,
      p_limit: limit,
      p_offset: offset,
    });
    for (const item of feed.rows) {
      if (
        item.kind !== "inquiry" &&
        item.source_table !== "romiku_website_inquiries"
      )
        rows.push(item);
    }
    offset += feed.rows.length;
    if (offset >= feed.total || feed.rows.length < limit) {
      return {
        rows,
        total: rows.length,
        collectionCount: feed.counts.collection,
        unknown_total: feed.unknown_total,
        potential_receivables: feed.potential_receivables,
      };
    }
  }
}
