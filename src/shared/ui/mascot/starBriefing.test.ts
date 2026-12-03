import { describe, expect, it } from "vitest";
import { selectBriefingItems } from "./starBriefing";

// Tests run with TZ=UTC.
const today = new Date("2026-03-04T09:00:00Z").toDateString();
const tags = [{ id: "t1", name: "Học" }, { id: "t2", name: "Việc nhà" }];

describe("selectBriefingItems", () => {
  it("lists unfinished tasks due today, with their tag names", () => {
    const { pendingTasks } = selectBriefingItems(
      [
        { title: "Nộp bài", completed: false, dueAt: "2026-03-04T15:00:00Z", tagId: "t1" },
        { title: "Giặt đồ", completed: false, dueAt: "2026-03-04T18:00:00Z", tagId: null },
      ],
      [],
      tags,
      today,
    );
    expect(pendingTasks).toEqual([
      { title: "Nộp bài", tagName: "Học" },
      { title: "Giặt đồ", tagName: null },
    ]);
  });

  it("skips finished tasks and tasks due on another day", () => {
    const { pendingTasks } = selectBriefingItems(
      [
        { title: "Xong rồi", completed: true, dueAt: "2026-03-04T10:00:00Z" },
        { title: "Mai", completed: false, dueAt: "2026-03-05T10:00:00Z" },
        { title: "Hôm qua", completed: false, dueAt: "2026-03-03T10:00:00Z" },
      ],
      [],
      tags,
      today,
    );
    expect(pendingTasks).toEqual([]);
  });

  it("counts an unfinished task with no due date as today's", () => {
    const { pendingTasks } = selectBriefingItems([{ title: "Lúc nào cũng được", completed: false, dueAt: null }], [], tags, today);
    expect(pendingTasks.map((t) => t.title)).toEqual(["Lúc nào cũng được"]);
  });

  it("lists today's events and ignores other days", () => {
    const { todayEvents } = selectBriefingItems(
      [],
      [
        { title: "Họp nhóm", startAt: "2026-03-04T02:00:00Z", tagId: "t2" },
        { title: "Mai họp", startAt: "2026-03-05T02:00:00Z" },
      ],
      tags,
      today,
    );
    expect(todayEvents).toEqual([{ title: "Họp nhóm", tagName: "Việc nhà" }]);
  });

  it("uses null for a tag that no longer exists", () => {
    const { pendingTasks } = selectBriefingItems([{ title: "x", completed: false, tagId: "gone" }], [], tags, today);
    expect(pendingTasks[0].tagName).toBeNull();
  });

  it("returns empty lists for no data", () => {
    expect(selectBriefingItems([], [], [], today)).toEqual({ pendingTasks: [], todayEvents: [] });
  });
});
