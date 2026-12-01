import { useState } from "react";
import { startOfDay, startOfWeek, endOfWeek, eachDayOfInterval, isSameDay, setHours, setMinutes } from "date-fns";
import { CalendarItem } from "@/features/calendar/presentation/types";
import { DEFAULT_EVENT_LAYOUT, getEventLayoutStyles } from "@/features/calendar/presentation/calendarUtils";
import { STORAGE_KEYS } from "@/shared/client/storageKeys";
import { HOUR_ROW_PX, visibleHours, dayColumnHeight } from "@/features/calendar/presentation/timeGrid";
import { useHiddenHours } from "@/features/calendar/presentation/components/useHiddenHours";
import { TimeGridHeader } from "@/features/calendar/presentation/components/TimeGridHeader";
import { HourLabels } from "@/features/calendar/presentation/components/HourLabels";
import { HourContextMenu } from "@/features/calendar/presentation/components/HourContextMenu";

interface TimeGridViewProps {
  currentDate: Date;
  view: "week" | "day";
  selectedSlot: { date: Date; hour: number } | null;
  setSelectedSlot: (slot: { date: Date; hour: number }) => void;
  openCreatePopup: (start: Date, end: Date) => void;
  handleDropOnGrid: (event: React.DragEvent, day: Date, hour: number) => void;
  itemsOnDay: (day: Date) => CalendarItem[];
  renderItemCard: (item: CalendarItem, view: "week" | "day", layout: typeof DEFAULT_EVENT_LAYOUT) => React.ReactNode;
  showToast: (message: string) => void;
}

/** Snap a vertical pointer position inside an hour cell to 10-minute increments. */
function snapCellMinutes(cell: HTMLElement, clientY: number, hour: number): number {
  const rect = cell.getBoundingClientRect();
  const offsetY = Math.max(0, Math.min(rect.height, clientY - rect.top));
  const snapped = Math.round(((offsetY / rect.height) * 60) / 10) * 10;
  return Math.min(24 * 60, hour * 60 + snapped);
}

/** Convert minutes from midnight to Y pixels inside the visible-hours column. */
function minutesToY(totalMinutes: number, hiddenHours: readonly number[]): number {
  const clamped = Math.max(0, Math.min(24 * 60, totalMinutes));
  const hour = Math.floor(clamped / 60);
  const minute = clamped % 60;
  const visible = visibleHours(hiddenHours);
  const visibleBefore = visible.filter((h) => h < hour).length;
  const inHiddenHour = hiddenHours.includes(hour);
  return visibleBefore * HOUR_ROW_PX + (inHiddenHour ? 0 : (minute / 60) * HOUR_ROW_PX);
}

function formatMinutesLabel(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, totalMinutes));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function TimeGridView({
  currentDate, view, selectedSlot, setSelectedSlot, openCreatePopup,
  handleDropOnGrid, itemsOnDay, renderItemCard, showToast,
}: TimeGridViewProps) {
  const { hiddenHours, hourMenu, openHourMenu, closeHourMenu, hideHour, showAllHours } = useHiddenHours(
    STORAGE_KEYS.calendarHiddenHours,
    showToast,
  );
  // Drag selection state for time grid (stored in minutes from midnight, snapped to 10m)
  const [dragStart, setDragStart] = useState<{ date: Date; minutes: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ date: Date; minutes: number } | null>(null);
  const [isDraggingGrid, setIsDraggingGrid] = useState(false);

  const handleGridMouseDown = (e: React.MouseEvent<HTMLDivElement>, date: Date, hour: number) => {
    const minutes = snapCellMinutes(e.currentTarget, e.clientY, hour);
    setIsDraggingGrid(true);
    setDragStart({ date, minutes });
    setDragCurrent({ date, minutes });
    setSelectedSlot({ date, hour });
  };

  const handleGridMouseMove = (e: React.MouseEvent<HTMLDivElement>, hour: number) => {
    if (!isDraggingGrid || !dragStart) return;
    const minutes = snapCellMinutes(e.currentTarget, e.clientY, hour);
    setDragCurrent({ date: dragStart.date, minutes });
  };

  const handleGridMouseUp = () => {
    if (isDraggingGrid && dragStart && dragCurrent) {
      setIsDraggingGrid(false);

      const minM = Math.min(dragStart.minutes, dragCurrent.minutes);
      const rawMaxM = Math.max(dragStart.minutes, dragCurrent.minutes);
      // Treat a plain click (< 10m drag) as a 1-hour slot starting at the clicked 10-minute mark.
      const endM = rawMaxM - minM >= 10 ? rawMaxM : Math.min(24 * 60, minM + 60);

      const base = startOfDay(dragStart.date);
      const start = setMinutes(setHours(base, Math.floor(minM / 60)), minM % 60);
      const end = setMinutes(setHours(base, Math.floor(endM / 60)), endM % 60);

      openCreatePopup(start, end);
      setDragStart(null);
      setDragCurrent(null);
    }
  };
  const weekDays = eachDayOfInterval({
    start: startOfWeek(currentDate, { weekStartsOn: 1 }),
    end: endOfWeek(currentDate, { weekStartsOn: 1 })
  });

  const renderDragOverlay = (day: Date) => {
    if (!isDraggingGrid || !dragStart || !dragCurrent || !isSameDay(dragStart.date, day)) return null;
    const minM = Math.min(dragStart.minutes, dragCurrent.minutes);
    const maxM = Math.max(dragStart.minutes, dragCurrent.minutes);
    const displayEndM = maxM - minM >= 10 ? maxM : Math.min(24 * 60, minM + 10);
    const top = minutesToY(minM, hiddenHours);
    const bottom = minutesToY(displayEndM, hiddenHours);
    const height = Math.max(10, bottom - top);
    return (
      <div
        style={{ top: `${top}px`, height: `${height}px` }}
        className="pointer-events-none absolute inset-x-1 z-20 rounded-xl border-2 border-primary/60 bg-purple-200/50 px-2 py-0.5 text-2xs font-black text-purple-950 shadow-sm"
      >
        {formatMinutesLabel(minM)} – {formatMinutesLabel(maxM - minM >= 10 ? maxM : Math.min(24 * 60, minM + 60))}
      </div>
    );
  };

  /** Hour cells for one day. Drag to select a time range (10-minute steps) or drop a note to create a task. */
  const renderHourCells = (day: Date, cellClassName = "") =>
    visibleHours(hiddenHours).map((hour) => {
      const isSelectedSlot = selectedSlot && isSameDay(selectedSlot.date, day) && selectedSlot.hour === hour;

      return (
        <div
          key={hour}
          onMouseDown={(e) => handleGridMouseDown(e, day, hour)}
          onMouseMove={(e) => handleGridMouseMove(e, hour)}
          onMouseUp={handleGridMouseUp}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => handleDropOnGrid(e, day, hour)}
          className={`h-[50px] border-b border-gray-50 transition-colors select-none ${cellClassName} ${
            isSelectedSlot && !isDraggingGrid ? "ring-2 ring-inset ring-primary/40 bg-purple-50/10" : "hover:bg-purple-50/10"
          }`}
        />
      );
    });

  /** Position event and task cards within the hour column, placing overlapping items side by side. */
  const renderTimedItems = (day: Date, variant: "week" | "day") => {
    const dayItems = itemsOnDay(day);
    const layouts = getEventLayoutStyles(dayItems, day, hiddenHours);
    return dayItems.map((item) => {
      const layout = layouts[item.id] || DEFAULT_EVENT_LAYOUT;
      return layout.visible ? renderItemCard(item, variant, layout) : null;
    });
  };
  return (
    <>
      <div className="min-w-[600px] h-full flex flex-col" onMouseLeave={handleGridMouseUp}>
        <TimeGridHeader
          view={view}
          weekDays={weekDays}
          date={currentDate}
          hiddenCount={hiddenHours.length}
          onShowAllHours={showAllHours}
        />

        {/* Hour Grid and Columns */}
        <div className="flex-1 overflow-y-auto max-h-[600px] relative scrollbar-thin">
          <div className="grid grid-cols-8 relative">
            <HourLabels hiddenHours={hiddenHours} onHourClick={openHourMenu} />

            {view === "week" ? (
              weekDays.map((day) => (
                <div
                  key={day.toISOString()}
                  style={{ height: `${dayColumnHeight(hiddenHours)}px` }}
                  className={`col-span-1 relative border-r border-gray-50 ${isSameDay(day, new Date()) ? "bg-purple-50/5" : ""}`}
                >
                  {renderHourCells(day, "hour-cell")}
                  {renderDragOverlay(day)}
                  {renderTimedItems(day, "week")}
                </div>
              ))
            ) : (
              <div style={{ height: `${dayColumnHeight(hiddenHours)}px` }} className="col-span-7 relative day-cell">
                {renderHourCells(currentDate)}
                {renderDragOverlay(currentDate)}
                {renderTimedItems(currentDate, "day")}
              </div>
            )}
          </div>
        </div>
      </div>
      <HourContextMenu
        menu={hourMenu}
        canShowAll={hiddenHours.length > 0}
        onHide={hideHour}
        onShowAll={showAllHours}
        onClose={closeHourMenu}
      />
    </>
  );
}
