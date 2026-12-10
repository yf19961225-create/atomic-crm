import { describe, expect, it } from "vitest";
import { groupOutboundBoard, outboundBoardStats } from "./outboundBoard";

const today = "2026-12-10";

describe("groupOutboundBoard", () => {
  it("puts each company in its stage, soonest follow-up first", () => {
    const board = groupOutboundBoard(
      [
        { id: "a", status: "contacted", next_follow_up_at: "2026-12-14" },
        { id: "b", status: "no_reply", next_follow_up_at: "2026-12-08" },
        { id: "c", status: "to_develop" },
        { id: "d", status: "purchase_intent" },
        { id: "e", status: "sampling" },
      ],
      today,
    );
    expect(board.contacted.map((r) => r.id)).toEqual(["b", "a"]);
    expect(board.new.map((r) => r.id)).toEqual(["c"]);
    expect(board.talking.map((r) => r.id)).toEqual(["d"]);
    expect(board.quoting.map((r) => r.id)).toEqual(["e"]);
  });

  it("leaves invalid and archived companies off the board", () => {
    const board = groupOutboundBoard(
      [
        { id: "x", status: "invalid" },
        { id: "y", status: "contacted", archived_at: "2026-12-01" },
      ],
      today,
    );
    expect(Object.values(board).flat()).toEqual([]);
  });
});

describe("outboundBoardStats", () => {
  it("counts new companies, due follow-ups and the reply rate", () => {
    const stats = outboundBoardStats(
      [
        { id: 1, status: "contacted", created_at: "2026-12-02T03:00:00Z" },
        {
          id: 2,
          status: "no_reply",
          created_at: "2026-11-02T03:00:00Z",
          next_follow_up_at: "2026-12-09",
        },
        { id: 3, status: "replied", created_at: "2026-10-02T03:00:00Z" },
        { id: 4, status: "to_develop", created_at: "2026-12-05T03:00:00Z" },
      ],
      today,
      "2026-12-01",
    );
    expect(stats).toEqual({ addedThisMonth: 2, dueToday: 1, replyRate: 33 });
  });
});
