"use client";

import { useTranslations } from "next-intl";
import { hourLabel, visibleHours } from "../timeGrid";

interface HourLabelsProps {
  hiddenHours: number[];
  /** Open the hour menu at the pointer position. */
  onHourClick: (hour: number, x: number, y: number) => void;
}

/** Hour labels along the left edge of the week or day grid. */
export function HourLabels({ hiddenHours, onHourClick }: HourLabelsProps) {
  const tc = useTranslations("common");
  return (
    <div className="col-span-1 flex select-none flex-col border-r border-gray-50">
      {visibleHours(hiddenHours).map((hour) => (
        <div
          key={hour}
          role="button"
          tabIndex={0}
          aria-label={`${hourLabel(hour)}. ${tc("timeGrid.clickToHide")}`}
          onClick={(e) => {
            e.preventDefault();
            onHourClick(hour, e.clientX, e.clientY);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter" && e.key !== " ") return;
            e.preventDefault();
            // A keyboard has no pointer position, so open the menu next to the label instead.
            const box = e.currentTarget.getBoundingClientRect();
            onHourClick(hour, box.right, box.top + box.height / 2);
          }}
          className="flex h-[50px] cursor-pointer items-center justify-center border-b border-gray-50 text-2xs font-bold text-ink-muted transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-action"
          title={tc("timeGrid.clickToHide")}
        >
          {hourLabel(hour)}
        </div>
      ))}
    </div>
  );
}
