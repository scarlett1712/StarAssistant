import { defaultSeriesWindow, generateRecurringInstances } from "@/shared/domain/recurrence";
import {
  parseInstanceId,
  planSeriesDelete,
  planSeriesUpdate,
  resolveDeleteMode,
  resolveInstanceStart,
  resolveSeriesMode,
  sentFields,
  type SeriesAction,
  type SeriesWrite,
} from "@/shared/domain/recurringSeries";
import { badRequest, notFound } from "@/shared/application/errors";
import { eventSeries, type CalendarEventFields } from "../domain/eventSeries";
import { calendarRepository } from "../infrastructure/calendarRepository";
import type { CreateCalendarEventInput, UpdateCalendarEventInput } from "./calendarSchemas";

export interface CalendarWindow {
  /** Default to three months ago. */
  start?: Date;
  /** Default to six months from now. */
  end?: Date;
}

/** Events in the requested range, with recurring events expanded into individual occurrences. */
export async function listCalendarEvents(userId: string, window: CalendarWindow = {}) {
  const defaults = defaultSeriesWindow();
  const windowStart = window.start ?? defaults.start;
  const windowEnd = window.end ?? defaults.end;
  const events = await calendarRepository.findInWindow(userId, windowStart, windowEnd);
  // A single event is returned as it is, so the window filter applies to it here as well as in the query.
  return events
    .flatMap((event) => generateRecurringInstances(event, windowStart, windowEnd))
    .filter((event) => event.recurrence && event.recurrence !== "NONE" ? true : event.startAt <= windowEnd && event.endAt >= windowStart);
}

export function createCalendarEvent(userId: string, input: CreateCalendarEventInput) {
  return calendarRepository.create(userId, {
    title: input.title,
    description: input.description ?? null,
    startAt: input.startAt,
    endAt: input.endAt,
    allDay: input.allDay ?? false,
    tagId: input.tagId ?? null,
    color: input.color ?? null,
    notification: input.notification ?? false,
    noteColor: input.noteColor ?? null,
    recurrence: input.recurrence ?? null,
    recurrenceEnd: input.recurrenceEnd ?? null,
  });
}

/**
 * Update an event. For recurring events, requestedMode selects the scope: "one" detaches the occurrence,
 * "future" updates this and later occurrences, and "all" updates the series identified by seriesIdOf(id).
 * By default an occurrence ID uses "one" and a series ID uses "all". Tasks share this flow through planSeriesUpdate.
 */
export async function updateCalendarEvent(userId: string, input: UpdateCalendarEventInput, requestedMode?: unknown) {
  const { id, ...patch } = input;
  const ref = parseInstanceId(id);
  const mode = resolveSeriesMode(requestedMode, ref.isInstance ? "one" : "all", "all");

  const event = await calendarRepository.findById(userId, ref.seriesId);
  if (!event) throw notFound("calendar.event.notFound");

  assertEndNotBeforeStart(event, patch, ref.isInstance, mode);

  const action = planSeriesUpdate(eventSeries, event, ref, patch, mode);
  if (action.kind === "wholeRecord") {
    const data = sentFields(patch);
    if (mode === "all" && ref.isInstance) {
      const instanceStart = resolveInstanceStart(ref, event.startAt);
      if (!instanceStart) throw badRequest("calendar.event.invalidId");
      if (data.startAt || data.endAt) {
        const savedStart = new Date(event.startAt);
        const savedDurationMs = new Date(event.endAt).getTime() - savedStart.getTime();
        const instanceEnd = new Date(instanceStart.getTime() + savedDurationMs);
        const startDeltaMs = data.startAt ? data.startAt.getTime() - instanceStart.getTime() : 0;
        const adjustedStart = new Date(savedStart.getTime() + startDeltaMs);
        const editedDurationMs = (data.endAt ?? instanceEnd).getTime() - (data.startAt ?? instanceStart).getTime();
        if (editedDurationMs < 0) throw badRequest("calendar.event.endBeforeStart");
        if (data.startAt) data.startAt = adjustedStart;
        if (data.endAt) data.endAt = new Date(adjustedStart.getTime() + editedDurationMs);
      }
    }
    return calendarRepository.update(userId, ref.seriesId, data);
  }
  return calendarRepository.applySeriesWrites(userId, ref.seriesId, requireWrites(action));
}

/**
 * Delete an event. For an occurrence ID (_rec_), "one" or an omitted mode skips that occurrence, "future" removes it
 * and later occurrences, and "all" removes the series. For a series ID, "one" skips the first occurrence, otherwise delete the record.
 * Tasks share this flow through planSeriesDelete.
 */
export async function deleteCalendarEvent(userId: string, id: string, requestedMode?: unknown) {
  const ref = parseInstanceId(id);
  const mode = resolveDeleteMode(ref, requestedMode);
  const event = mode === "all" ? null : await calendarRepository.findById(userId, ref.seriesId);

  const action = planSeriesDelete(eventSeries, event, ref, mode);
  if (action.kind === "wholeRecord") {
    await calendarRepository.deleteById(userId, ref.seriesId);
    return;
  }
  await calendarRepository.applySeriesWrites(userId, ref.seriesId, requireWrites(action));
}

/**
 * An edit may send only one of startAt and endAt, so the pair is checked after combining the patch with what is saved.
 * Creating an event already refuses an end before the start, but editing did not: moving only the start past the saved
 * end, or only the end before the saved start, was stored and gave the event a negative length.
 *
 * Editing a single occurrence in "one" or "future" mode replaces both times with the occurrence's own, so only an end
 * that was sent is compared, and it is compared with the start that will actually be used.
 */
function assertEndNotBeforeStart(
  saved: { startAt: Date; endAt: Date },
  patch: { startAt?: Date; endAt?: Date },
  isInstance: boolean,
  mode: string,
) {
  if (patch.startAt === undefined && patch.endAt === undefined) return;
  // An occurrence edit in "one" or "future" mode sends the occurrence's own start and end together, and the saved
  // series times are not the ones that will be used.
  const startAt = patch.startAt ?? saved.startAt;
  const endAt = patch.endAt ?? saved.endAt;
  if (isInstance && (patch.startAt === undefined || patch.endAt === undefined)) return;
  if (endAt < startAt) throw badRequest("calendar.event.endBeforeStart");
}

function requireWrites(action: SeriesAction<CalendarEventFields>): SeriesWrite<CalendarEventFields>[] {
  if (action.kind === "notFound") throw notFound("calendar.event.notFound");
  if (action.kind === "invalidId") throw badRequest("calendar.event.invalidId");
  if (action.kind !== "writes") throw new Error(`Unexpected series action ${action.kind}`);
  return action.writes;
}
