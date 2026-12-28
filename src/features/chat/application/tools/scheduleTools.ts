import { createCalendarEventSchema, updateCalendarEventSchema } from "@/features/calendar/application/calendarSchemas";
import {
  createCalendarEvent,
  deleteCalendarEvent,
  updateCalendarEvent,
} from "@/features/calendar/application/calendarUseCases";
import { createTaskSchema, updateTaskSchema } from "@/features/tasks/application/taskSchemas";
import { createTask, deleteTask, updateTask } from "@/features/tasks/application/taskUseCases";
import { defaultSeriesWindow, generateRecurringInstances } from "@/shared/domain/recurrence";
import { withAppOffset } from "@/shared/domain/time";
import { chatRepository } from "../../infrastructure/chatRepository";
import { dateOr, invalidArgs, str, type ToolHandlers } from "./toolArgs";

/** Tasks and calendar events. */
export const scheduleTools = {
  async get_tasks_and_events({ args, userId }) {
    const search = str(args.search);
    const now = new Date();
    const defaults = defaultSeriesWindow(now);
    const windowStart = dateOr(args.startDate, defaults.start);
    const windowEnd = dateOr(args.endDate, defaults.end);

    const [pendingTasks, events] = await Promise.all([
      chatRepository.pendingTasksMatching(userId, search),
      chatRepository.eventsMatching(userId, search),
    ]);
    const upcomingEvents = events
      .flatMap((event) => generateRecurringInstances(event, windowStart, windowEnd))
      .filter((inst) => {
        const start = new Date(inst.startAt);
        return start >= windowStart && start <= windowEnd;
      });

    return {
      success: true,
      pendingTasksCount: pendingTasks.length,
      pendingTasks,
      upcomingEventsCount: upcomingEvents.length,
      upcomingEvents,
    };
  },
  async add_task({ args, userId, sessionId }) {
    const title = str(args.title);
    if (!title) return { error: "Thiếu tiêu đề công việc" };
    // The deadline is optional, but if the user gave one it must not be dropped: "remind me tomorrow 9am" used to save a
    // task with no deadline while still telling the user it was added.
    const parsed = createTaskSchema.safeParse({
      title,
      description: str(args.description),
      dueAt: args.dueAt ? withAppOffset(args.dueAt) : undefined,
    });
    if (!parsed.success) return invalidArgs(parsed.error);
    const task = await createTask(userId, parsed.data);
    await chatRepository.logAction(sessionId, "ADD_TASK", task);
    return {
      success: true,
      title,
      hasDeadline: parsed.data.dueAt != null,
      message: `Đã thêm nhiệm vụ "${title}" vào ghi chú cho bạn iu nè! 📝`,
    };
  },
  async update_task({ args, userId, sessionId }) {
    const id = str(args.id);
    if (!id) return { error: "Thiếu ID nhiệm vụ" };
    const parsed = updateTaskSchema.safeParse({
      id,
      title: str(args.title),
      description: args.description !== undefined ? str(args.description) ?? null : undefined,
      dueAt: args.dueAt ? withAppOffset(args.dueAt) : undefined,
      completed: typeof args.completed === "boolean" ? args.completed : undefined,
    });
    if (!parsed.success) return invalidArgs(parsed.error);
    const updated = await updateTask(userId, parsed.data);
    if (updated) await chatRepository.logAction(sessionId, "UPDATE_TASK", updated);
    return { success: true, task: updated, message: "Đã cập nhật nhiệm vụ rồi nha! ✨" };
  },
  async delete_task({ args, userId, sessionId }) {
    const id = str(args.id);
    if (!id) return { error: "Thiếu ID nhiệm vụ" };
    await deleteTask(userId, id);
    await chatRepository.logAction(sessionId, "DELETE_TASK", { id });
    return { success: true, id, message: "Đã xóa nhiệm vụ xong rồi nha! 🗑️" };
  },
  async add_event({ args, userId, sessionId }) {
    const title = str(args.title);
    if (!title) return { error: "Thiếu tiêu đề sự kiện" };
    const parsed = createCalendarEventSchema.safeParse({
      title,
      startAt: withAppOffset(args.startAt),
      endAt: withAppOffset(args.endAt),
    });
    if (!parsed.success) return invalidArgs(parsed.error);
    const event = await createCalendarEvent(userId, parsed.data);
    await chatRepository.logAction(sessionId, "ADD_EVENT", event);
    return { success: true, title, message: `Đã thêm sự kiện "${title}" vào lịch trình của cậu rồi nha! 📅` };
  },
  async update_event({ args, userId, sessionId }) {
    const id = str(args.id);
    if (!id) return { error: "Thiếu ID sự kiện" };
    const parsed = updateCalendarEventSchema.safeParse({
      id,
      title: str(args.title),
      description: args.description !== undefined ? str(args.description) ?? null : undefined,
      startAt: args.startAt ? withAppOffset(args.startAt) : undefined,
      endAt: args.endAt ? withAppOffset(args.endAt) : undefined,
    });
    if (!parsed.success) return invalidArgs(parsed.error);
    const updated = await updateCalendarEvent(userId, parsed.data);
    if (updated) await chatRepository.logAction(sessionId, "UPDATE_EVENT", updated);
    return { success: true, event: updated, message: "Đã cập nhật sự kiện lịch trình rồi nha! 📅" };
  },
  async delete_event({ args, userId, sessionId }) {
    const id = str(args.id);
    if (!id) return { error: "Thiếu ID sự kiện" };
    await deleteCalendarEvent(userId, id, "all");
    await chatRepository.logAction(sessionId, "DELETE_EVENT", { id });
    return { success: true, id, message: "Đã xóa sự kiện khỏi lịch trình rồi nha! 🗑️" };
  },
} satisfies ToolHandlers;
