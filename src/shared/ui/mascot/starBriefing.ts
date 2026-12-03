/** What the morning briefing mentions. */

export interface BriefingTask {
  title: string;
  completed: boolean;
  dueAt?: string | null;
  tagId?: string | null;
}

export interface BriefingEvent {
  title: string;
  startAt: string;
  tagId?: string | null;
}

export interface BriefingTag {
  id: string;
  name: string;
}

export interface BriefingItem {
  title: string;
  tagName: string | null;
}

/**
 * The tasks still to do today and the events happening today, each with its tag's name. A task with no due date counts as
 * today's until it is done. `todayStr` is `new Date().toDateString()`, so days are compared in the viewer's time zone.
 */
export function selectBriefingItems(
  tasks: BriefingTask[],
  events: BriefingEvent[],
  tags: BriefingTag[],
  todayStr: string,
): { pendingTasks: BriefingItem[]; todayEvents: BriefingItem[] } {
  const tagName = (tagId?: string | null) => (tagId ? new Map(tags.map((t) => [t.id, t.name])).get(tagId) ?? null : null);
  return {
    pendingTasks: tasks
      .filter((t) => !t.completed && (!t.dueAt || new Date(t.dueAt).toDateString() === todayStr))
      .map((t) => ({ title: t.title, tagName: tagName(t.tagId) })),
    todayEvents: events
      .filter((e) => new Date(e.startAt).toDateString() === todayStr)
      .map((e) => ({ title: e.title, tagName: tagName(e.tagId) })),
  };
}
