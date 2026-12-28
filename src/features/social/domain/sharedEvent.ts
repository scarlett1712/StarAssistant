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
