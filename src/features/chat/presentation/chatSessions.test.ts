import { describe, expect, it } from "vitest";
import {
  allSelected,
  idsParam,
  promoted,
  renamedSession,
  selectAll,
  toggleSelected,
  visibleSessions,
  withoutSessions,
  type Session,
} from "./chatSessions";

const s = (id: string, title: string): Session => ({ id, title, updatedAt: "2026-03-04T00:00:00.000Z" });
const list = [s("a", "Ăn gì hôm nay"), s("b", "Kế hoạch tuần"), s("c", "Ăn tối")];

describe("visibleSessions", () => {
  it("returns all sessions for an empty query", () => {
    expect(visibleSessions(list, null, "draft", "").map((x) => x.id)).toEqual(["a", "b", "c"]);
  });

  it("filters by title ignoring case", () => {
    expect(visibleSessions(list, null, "draft", "ĂN").map((x) => x.id)).toEqual(["a", "c"]);
    expect(visibleSessions(list, null, "draft", "kế").map((x) => x.id)).toEqual(["b"]);
  });

  it("returns nothing when nothing matches", () => {
    expect(visibleSessions(list, null, "draft", "zzz")).toEqual([]);
  });

  it("adds the unsaved draft session at the top while it is the active one", () => {
    const draft = s("draft", "Cuộc trò chuyện mới");
    expect(visibleSessions(list, draft, "draft", "").map((x) => x.id)).toEqual(["draft", "a", "b", "c"]);
  });

  it("does not add the draft twice once the server lists it", () => {
    const draft = s("draft", "Mới");
    expect(visibleSessions([draft, ...list], draft, "draft", "").map((x) => x.id)).toEqual(["draft", "a", "b", "c"]);
  });

  it("does not add a current session that is not the draft", () => {
    expect(visibleSessions(list, s("z", "Khác"), "draft", "").map((x) => x.id)).toEqual(["a", "b", "c"]);
  });

  it("filters the draft by title like any other session", () => {
    expect(visibleSessions(list, s("draft", "Mới"), "draft", "kế").map((x) => x.id)).toEqual(["b"]);
  });

  it("does not change the list it was given", () => {
    const copy = [...list];
    visibleSessions(list, s("draft", "Mới"), "draft", "");
    expect(list).toEqual(copy);
  });
});

describe("selection", () => {
  it("toggles an id in and out", () => {
    expect(toggleSelected([], "a")).toEqual(["a"]);
    expect(toggleSelected(["a", "b"], "a")).toEqual(["b"]);
    expect(toggleSelected(["a"], "b")).toEqual(["a", "b"]);
  });

  it("knows when all visible sessions are selected", () => {
    expect(allSelected(list, ["a", "b", "c"])).toBe(true);
    expect(allSelected(list, ["a", "b"])).toBe(false);
  });

  it("never reports all selected for an empty list", () => {
    expect(allSelected([], [])).toBe(false);
  });

  it("selects and clears all", () => {
    expect(selectAll(list, true)).toEqual(["a", "b", "c"]);
    expect(selectAll(list, false)).toEqual([]);
  });

  it("joins ids for a bulk delete", () => {
    expect(idsParam(["a", "b"])).toBe("a,b");
    expect(idsParam([])).toBe("");
  });
});

describe("list changes", () => {
  it("removes deleted sessions", () => {
    expect(withoutSessions(list, ["a", "c"]).map((x) => x.id)).toEqual(["b"]);
    expect(withoutSessions(list, [])).toEqual(list);
  });

  it("renames one session and leaves the others alone", () => {
    const out = renamedSession(list, "b", "Mới");
    expect(out.map((x) => x.title)).toEqual(["Ăn gì hôm nay", "Mới", "Ăn tối"]);
    expect(out[0]).toBe(list[0]);
  });

  it("moves a session to the top without duplicating it", () => {
    expect(promoted(list, s("c", "Ăn tối")).map((x) => x.id)).toEqual(["c", "a", "b"]);
    expect(promoted(list, s("new", "Mới")).map((x) => x.id)).toEqual(["new", "a", "b", "c"]);
  });
});
