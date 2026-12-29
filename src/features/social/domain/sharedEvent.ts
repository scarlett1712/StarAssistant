export type ShareLevel = "NONE" | "BUSY_ONLY" | "FULL";
/** An event's own setting. DEFAULT follows the share rule between the two users. */
export type EventVisibility = "DEFAULT" | "PRIVATE" | "BUSY_ONLY" | "FULL";

export interface ShareableEvent {
  id: string;
  title: string;
  description: string | null;
  startAt: Date;
  endAt: Date;
  allDay: boolean;
  color: string | null;
  visibility: EventVisibility;
}

const BUSY_TITLE = "Bận";
const DEFAULT_TASK_DURATION_MS = 60 * 60 * 1000;

/** The event's own visibility wins. Otherwise the level the owner granted this viewer applies. */
export function effectiveShareLevel(visibility: EventVisibility, grantedLevel: ShareLevel): ShareLevel {
  if (visibility === "FULL" || visibility === "BUSY_ONLY") return visibility;
  return grantedLevel;
}

/** The event as the viewer may see it: complete, only its time ("busy"), or null when it is not shared at all. */
export function toSharedEvent(event: ShareableEvent, level: ShareLevel, busyColor: string) {
  if (level === "NONE") return null;
  const isBusyOnly = level === "BUSY_ONLY";
  return {
    id: event.id,
    startAt: event.startAt,
    endAt: event.endAt,
    allDay: event.allDay,
    title: isBusyOnly ? BUSY_TITLE : event.title,
    description: isBusyOnly ? null : event.description,
    color: isBusyOnly ? busyColor : event.color,
    visibility: level,
  };
}

export type SharedEvent = NonNullable<ReturnType<typeof toSharedEvent>>;

/** Apply toSharedEvent to every event and leave out the ones the viewer may not see. */
export function toSharedEvents(
  events: readonly ShareableEvent[],
  levelOf: (event: ShareableEvent) => ShareLevel,
  busyColor: string,
): SharedEvent[] {
  return events.flatMap((event) => toSharedEvent(event, levelOf(event), busyColor) ?? []);
}

/** Convert an incomplete task with a due date into a masked busy block (1 hour by default). */
export function taskToBusyEvent(task: { id: string; dueAt: Date }, busyColor: string): SharedEvent {
  const startAt = new Date(task.dueAt);
  const endAt = new Date(startAt.getTime() + DEFAULT_TASK_DURATION_MS);
  return {
    id: `busy-task-${task.id}`,
    startAt,
    endAt,
    allDay: false,
    title: BUSY_TITLE,
    description: null,
    color: busyColor,
    visibility: "BUSY_ONLY",
  };
}

/**
 * Merge overlapping or back-to-back BUSY_ONLY blocks into single continuous blocks.
 * FULL events are preserved unchanged and both groups are returned sorted by startAt.
 */
export function mergeBusyIntervals(events: readonly SharedEvent[], busyColor: string): SharedEvent[] {
  const full: SharedEvent[] = [];
  const busy: SharedEvent[] = [];
  for (const event of events) {
    if (event.visibility === "BUSY_ONLY") busy.push(event);
    else full.push(event);
  }
  if (busy.length <= 1) {
    return [...full, ...busy].sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
  }

  busy.sort((a, b) => a.startAt.getTime() - b.startAt.getTime() || a.endAt.getTime() - b.endAt.getTime());
  const merged: SharedEvent[] = [];
  for (const next of busy) {
    const prev = merged.at(-1);
    if (prev && next.startAt.getTime() <= prev.endAt.getTime()) {
      prev.endAt = new Date(Math.max(prev.endAt.getTime(), next.endAt.getTime()));
      prev.allDay = prev.allDay || next.allDay;
      prev.title = BUSY_TITLE;
      prev.description = null;
      prev.color = busyColor;
    } else {
      merged.push({ ...next, startAt: new Date(next.startAt), endAt: new Date(next.endAt) });
    }
  }

  return [...full, ...merged].sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
}
