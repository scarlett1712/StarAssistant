"use client";

import { useTranslations } from "next-intl";
import {
  WEEKDAY_ORDER,
  formatWeeklyRecurrence,
  isWeeklyRecurrence,
  parseWeeklyDays,
} from "@/shared/domain/recurrence";
import { Field, Select, cn } from "@/shared/ui/components";
import { DateTimeInput } from "./DateTimeInput";

const WEEKDAY_LABELS: Record<number, string> = {
  1: "T2",
  2: "T3",
  3: "T4",
  4: "T5",
  5: "T6",
  6: "T7",
  0: "CN",
};

interface RecurrenceFieldsProps {
  recurrence: string;
  onRecurrenceChange: (value: string) => void;
  recurrenceEnd: string;
  onRecurrenceEndChange: (value: string) => void;
  /** Optional start/deadline date string used to pre-select its weekday when enabling weekly repeat. */
  referenceDate?: string;
}

/** Local date-time value at 23:59 one month from today. */
function defaultRecurrenceEnd(): string {
  const end = new Date();
  end.setMonth(end.getMonth() + 1);
  end.setHours(23, 59, 0, 0);
  const local = new Date(end.getTime() - end.getTimezoneOffset() * 60 * 1000);
  return local.toISOString().slice(0, 16);
}

function defaultWeekday(referenceDate?: string): number {
  if (referenceDate) {
    const parsed = new Date(referenceDate);
    if (!Number.isNaN(parsed.getTime())) return parsed.getDay();
  }
  return new Date().getDay();
}

/**
 * Choose a recurrence and its end time. Weekly recurrence allows picking specific weekdays
 * with circular toggle buttons (T2..CN). The first selection suggests an end date one month later.
 * Move a midnight end time to 23:59 to include the entire final day.
 */
export function RecurrenceFields({
  recurrence,
  onRecurrenceChange,
  recurrenceEnd,
  onRecurrenceEndChange,
  referenceDate,
}: RecurrenceFieldsProps) {
  const tc = useTranslations("common");
  const isWeekly = isWeeklyRecurrence(recurrence);
  const selectValue = isWeekly ? "WEEKLY" : recurrence || "NONE";
  const selectedDays = parseWeeklyDays(recurrence) ?? (isWeekly ? [defaultWeekday(referenceDate)] : []);

  const toggleDay = (day: number) => {
    const exists = selectedDays.includes(day);
    if (exists && selectedDays.length === 1) return; // Always keep at least one weekday selected.
    const nextDays = exists ? selectedDays.filter((d) => d !== day) : [...selectedDays, day];
    onRecurrenceChange(formatWeeklyRecurrence(nextDays));
  };

  return (
    <>
      <Field label={tc("schedule.repeat")}>
        <Select
          value={selectValue}
          onChange={(e) => {
            const val = e.target.value;
            if (val === "WEEKLY") {
              const initialDays = parseWeeklyDays(recurrence) ?? [defaultWeekday(referenceDate)];
              onRecurrenceChange(formatWeeklyRecurrence(initialDays));
            } else {
              onRecurrenceChange(val);
            }
            if (val !== "NONE" && !recurrenceEnd) onRecurrenceEndChange(defaultRecurrenceEnd());
          }}
          className="block"
        >
          <option value="NONE">{tc("schedule.repeatNone")}</option>
          <option value="DAILY">{tc("schedule.repeatDaily")}</option>
          <option value="WEEKLY">{tc("schedule.repeatWeekly")}</option>
          <option value="MONTHLY">{tc("schedule.repeatMonthly")}</option>
        </Select>
      </Field>

      {isWeekly && (
        <Field label={tc("schedule.repeatDays")}>
          <div className="flex items-center justify-between gap-1.5 pt-0.5">
            {WEEKDAY_ORDER.map((day) => {
              const active = selectedDays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleDay(day)}
                  aria-pressed={active}
                  className={cn(
                    "flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold transition-all cursor-pointer",
                    active
                      ? "bg-primary text-white shadow-sm ring-2 ring-primary/25"
                      : "border border-line bg-surface-muted text-ink-secondary hover:border-primary/50 hover:text-primary",
                  )}
                >
                  {WEEKDAY_LABELS[day]}
                </button>
              );
            })}
          </div>
        </Field>
      )}

      {selectValue !== "NONE" && (
        <Field label={tc("schedule.repeatEnd")} className="w-full min-w-0">
          <DateTimeInput
            value={recurrenceEnd}
            onChange={(e) => {
              let val = e.target.value;
              if (val && val.includes("T")) {
                const [date, time] = val.split("T");
                if (time === "00:00") val = `${date}T23:59`;
              }
              onRecurrenceEndChange(val);
            }}
          />
        </Field>
      )}
    </>
  );
}
