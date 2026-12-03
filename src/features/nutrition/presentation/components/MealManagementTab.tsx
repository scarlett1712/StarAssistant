"use client";

import { useState } from "react";
import { format, addDays, subDays, isSameDay, parseISO, addMonths, subMonths, addWeeks, subWeeks } from "date-fns";
import { 
  AreaChart, 
  Area, 
  XAxis, 
  Tooltip as ChartTooltip, 
  ResponsiveContainer 
} from "recharts";
import { 
  ChevronLeft, 
  ChevronRight, 
  Plus, 
  Trash2, 
  Pencil,
  Utensils, 
  Calendar,
} from "lucide-react";
import { colors } from "@/shared/theme/tokens";
import { useTranslations } from "next-intl";
import { formatDate } from "@/shared/i18n/format";
import { MEAL_CATEGORIES } from "@/features/nutrition/domain/mealCategories";
import { TOAST_DURATION, Button, IconButton, LinkedDeleteModal, SegmentedControl, useToast } from "@/shared/ui/components";
import { MealDetailsModal } from "./MealDetailsModal";
import { MealFormModal } from "./MealFormModal";
import type { Meal, MealCategoryDetails } from "./mealTypes";
import { HOUR_ROW_PX, dayColumnHeight, visibleHours } from "@/features/calendar/presentation/timeGrid";
import { useHiddenHours } from "@/features/calendar/presentation/components/useHiddenHours";
import { MonthGrid } from "@/features/calendar/presentation/components/MonthGrid";
import { TimeGridHeader } from "@/features/calendar/presentation/components/TimeGridHeader";
import { HourLabels } from "@/features/calendar/presentation/components/HourLabels";
import { HourContextMenu } from "@/features/calendar/presentation/components/HourContextMenu";
import { MealTimeCard } from "./MealTimeCard";
import { useMeals } from "../useMeals";
import { useMealForm } from "../useMealForm";
import { useMealDeletion } from "../useMealDeletion";
import {
  calorieProgressPercent,
  isMealVisible,
  lastSevenDaysChart,
  mealTopOffset,
  mealsOnDay,
  monthGridDays,
  totalCalories,
  weekDaysOf,
} from "@/features/nutrition/domain/mealCalendar";
import { STORAGE_KEYS } from "@/shared/client/storageKeys";
import { DEFAULT_DAILY_CALORIES } from "@/shared/domain/healthDefaults";

const MEAL = MEAL_CATEGORIES;

/** Toasts on this screen stay visible slightly longer than the default. */
const TOAST_DURATION_MS = TOAST_DURATION.long;

export function MealManagementTab() {
  const t = useTranslations("nutrition");
  const tCam = useTranslations("diary.camera");
  const tc = useTranslations("common");
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [activeView, setActiveView] = useState<"list" | "month" | "week" | "day">("list");
  const [selectedMealForDetails, setSelectedMealForDetails] = useState<Meal | null>(null);

  const toast = useToast();
  const showToast = (msg: string) => toast.success(msg, { durationMs: TOAST_DURATION_MS });

  const { meals, profile, loading, loadMeals } = useMeals(selectedDate);
  const reloadMeals = () => loadMeals();
  const {
    showAddModal, editingMeal, isSubmitting,
    mealName, setMealName, grams, setGrams, calories, setCalories, category, mealTime, setMealTime,
    selectCategory, closeFormModal, openEditMeal, openNewMeal, openNewMealAtHour, onSubmit,
  } = useMealForm({ selectedDate, reloadMeals, showToast });
  const { deletingMeal, setDeletingMeal, deleteMeal, executeDeleteMeal } = useMealDeletion({
    meals,
    reloadMeals,
    showToast,
    onDeleted: () => setSelectedMealForDetails(null),
  });

  const { hiddenHours, hourMenu, openHourMenu, closeHourMenu, hideHour, showAllHours } = useHiddenHours(
    STORAGE_KEYS.nutritionHiddenHours,
    showToast,
  );

  // Categories helper
  const categoryConfig: Record<string, MealCategoryDetails> = {
    [MEAL.breakfast]: { label: t("meal.category.breakfast"), emoji: "🍳", bg: "bg-meal-breakfast-soft text-meal-breakfast", fill: colors.mealBreakfastSoft, border: colors.mealBreakfast, text: colors.mealBreakfast },
    [MEAL.lunch]: { label: t("meal.category.lunch"), emoji: "🍛", bg: "bg-meal-lunch-soft text-meal-lunch", fill: colors.mealLunchSoft, border: colors.mealLunch, text: colors.mealLunch },
    [MEAL.dinner]: { label: t("meal.category.dinner"), emoji: "🍲", bg: "bg-meal-dinner-soft text-meal-dinner", fill: colors.mealDinnerSoft, border: colors.mealDinner, text: colors.mealDinner },
    [MEAL.snack]: { label: t("meal.category.snack"), emoji: "🍎", bg: "bg-meal-snack-soft text-meal-snack", fill: colors.mealSnackSoft, border: colors.mealSnack, text: colors.mealSnack },
  };

  const getCategoryDetails = (note?: string | null): MealCategoryDetails => {
    const key = note || MEAL.snack;
    return categoryConfig[key] || { label: note || tc("meal.other"), emoji: "🍲", bg: "bg-gray-100 text-gray-600", fill: colors.mealSnackSoft, border: colors.inkMuted, text: colors.ink };
  };

  const weekDays = weekDaysOf(selectedDate);

  const selectedDayMeals = mealsOnDay(meals, selectedDate);
  const selectedDayTotal = totalCalories(selectedDayMeals);
  const targetCalories = profile?.dailyCalories || DEFAULT_DAILY_CALORIES;
  const progressPercent = calorieProgressPercent(selectedDayTotal, targetCalories);

  // Chart data for the last 7 days
  const chartData = lastSevenDaysChart(meals, new Date());

  const daysInMonth = monthGridDays(selectedDate);

  const handleMonthDayClick = (day: Date) => {
    setSelectedDate(day);
    setActiveView("day");
  };

  const openAddMealAtTime = (date: Date, hour: number) => {
    setSelectedDate(date);
    openNewMealAtHour(hour);
  };

  /** Click an empty hour cell to add a meal at that time. */
  const renderHourCells = (day: Date) =>
    visibleHours(hiddenHours).map((hour) => (
      <div
        key={hour}
        onClick={() => openAddMealAtTime(day, hour)}
        className="h-[50px] border-b border-gray-50 hover:bg-purple-50/10 cursor-crosshair transition-colors"
        title={t("meal.addAtTimeHint")}
      />
    ));

  const renderTimedMeals = (day: Date, variant: "week" | "day") =>
    meals
      .filter((m) => isSameDay(parseISO(m.eatenAt), day) && isMealVisible(m.eatenAt, hiddenHours))
      .map((meal) => (
        <MealTimeCard
          key={meal.id}
          meal={meal}
          category={getCategoryDetails(meal.note)}
          variant={variant}
          top={mealTopOffset(meal.eatenAt, hiddenHours, HOUR_ROW_PX)}
          onOpen={() => setSelectedMealForDetails(meal)}
        />
      ));

  if (loading) return <div className="p-8 text-center text-gray-500 font-bold">{tc("action.loadingData")}</div>;

  return (
    <div className="space-y-6 relative">
      
      {/* Top Header Selector: List vs Month vs Week vs Day */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-b border-gray-100 pb-4 mb-4">
        <h3 className="text-lg font-bold text-primary-ink">{t("meal.title")}</h3>
        <div id="tour-meal-views" className="w-full sm:w-96">
          <SegmentedControl
            size="sm"
            ariaLabel={t("meal.title")}
            options={[
              { value: "list", label: t("meal.viewList") },
              { value: "month", label: tc("period.month") },
              { value: "week", label: tc("period.week") },
              { value: "day", label: tc("period.day") },
            ]}
            value={activeView}
            onChange={setActiveView}
          />
        </div>
      </div>

      {/* LIST VIEW (Original layout) */}
      {activeView === "list" && (
        <div className="space-y-6">
          {/* Top Row: Week calendar picker & Progress card */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Calendar Week Selector */}
            <div id="tour-meal-week-picker" className="lg:col-span-2 bg-white rounded-3xl p-6 shadow-sm border border-gray-100">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-gray-800 capitalize">
                  {t("meal.monthTitle", { monthYear: formatDate(selectedDate, "MM/yyyy") })}
                </h2>
                <div className="flex gap-2">
                  <IconButton onClick={() => setSelectedDate(subDays(selectedDate, 7))} label={t("meal.previousWeek")}>
                    <ChevronLeft className="h-5 w-5" />
                  </IconButton>
                  <IconButton onClick={() => setSelectedDate(addDays(selectedDate, 7))} label={t("meal.nextWeek")}>
                    <ChevronRight className="h-5 w-5" />
                  </IconButton>
                </div>
              </div>
              
              <div className="grid grid-cols-7 gap-2">
                {weekDays.map(day => {
                  const isSelected = isSameDay(day, selectedDate);
                  const isToday = isSameDay(day, new Date());
                  const hasMeals = meals.some(m => isSameDay(parseISO(m.eatenAt), day));
                  
                  return (
                    <button 
                      key={day.toISOString()}
                      onClick={() => setSelectedDate(day)}
                      className={`flex flex-col items-center p-3 rounded-2xl transition-all ${
                        isSelected ? "bg-primary text-white shadow-md scale-105" : 
                        isToday ? "bg-primary-soft text-primary" : "hover:bg-gray-50 text-gray-600"
                      }`}
                    >
                      <span className={`text-2xs mb-1 ${isSelected ? "text-purple-100" : "text-gray-400"}`}>
                        {formatDate(day, "E")}
                      </span>
                      <span className="font-bold text-base">{format(day, "d")}</span>
                      {hasMeals && !isSelected && (
                        <div className="w-1.5 h-1.5 rounded-full bg-primary mt-1"></div>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Daily Calorie Goal Progress Card */}
            <div id="tour-meal-progress" className="bg-white rounded-3xl p-6 shadow-sm border border-gray-100 flex flex-col justify-between">
              <h3 className="text-gray-500 text-sm font-bold text-center">{t("meal.dayCalories", { dayMonth: format(selectedDate, "dd/MM") })}</h3>
              <div className="flex items-center justify-center gap-6 my-4">
                <div className="relative flex h-24 w-24 items-center justify-center">
                  <svg className="h-full w-full -rotate-90">
                    <circle cx="48" cy="48" r="40" stroke={colors.primarySoft} strokeWidth="8" fill="transparent" />
                    <circle 
                      cx="48" 
                      cy="48" 
                      r="40" 
                      stroke={colors.primary} 
                      strokeWidth="8" 
                      fill="transparent" 
                      strokeDasharray={251} 
                      strokeDashoffset={251 - (251 * progressPercent) / 100} 
                      strokeLinecap="round" 
                      className="transition-all duration-500"
                    />
                  </svg>
                  <div className="absolute text-center">
                    <span className="text-base font-black text-primary-ink">{progressPercent}%</span>
                  </div>
                </div>
                <div className="text-left space-y-1">
                  <div>
                    <p className="text-2xs text-gray-400 font-bold uppercase tracking-wider">{t("meal.consumed")}</p>
                    <p className="text-xl font-extrabold text-gray-800">{selectedDayTotal} <span className="text-xs text-gray-400 font-normal">{tc("unit.kcal")}</span></p>
                  </div>
                  <div>
                    <p className="text-2xs text-gray-400 font-bold uppercase tracking-wider">{t("meal.target")}</p>
                    <p className="text-sm font-bold text-primary">{targetCalories} <span className="text-xs text-primary/70 font-normal">{tc("unit.kcal")}</span></p>
                  </div>
                </div>
              </div>
              <div className="w-full bg-gray-100 rounded-full h-2">
                <div className="bg-primary h-2 rounded-full transition-all duration-500" style={{ width: `${progressPercent}%` }}></div>
              </div>
            </div>
          </div>

          {/* Meals List & Charts row */}
          <div className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 flex items-center justify-between">
                <h3 className="text-lg font-bold text-gray-800">
                  {t("meal.dayMenu", { dayMonth: format(selectedDate, "dd/MM") })}
                </h3>
                <Button
                  id="tour-meal-add-btn"
                  icon={<Plus className="h-4 w-4" />}
                  onClick={openNewMeal}
                >
                  {t("meal.addMeal")}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
              <div className="lg:col-span-2">
                <div className="bg-white rounded-3xl p-6 shadow-sm border border-gray-100 h-full">
                <div className="mb-6 flex items-center justify-between border-b border-gray-100 pb-4">
                  <span className="text-gray-500 font-bold">{t("meal.totalEnergy")}</span>
                  <span className="text-2xl font-black text-primary">{selectedDayTotal} <span className="text-base text-gray-400 font-normal">{tc("unit.kcal")}</span></span>
                </div>

                {selectedDayMeals.length === 0 ? (
                  <div className="text-center py-12 text-gray-400 flex flex-col items-center">
                    <Utensils className="h-12 w-12 mb-3 text-gray-200" />
                    <p className="text-sm font-medium">{t("meal.emptyDay")}</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {selectedDayMeals.map(meal => {
                      const cat = getCategoryDetails(meal.note);
                      return (
                        <div 
                          key={meal.id} 
                          onClick={() => setSelectedMealForDetails(meal)}
                          className="flex items-center justify-between p-4 rounded-2xl bg-gray-50 hover:bg-primary-subtle/50 transition-colors border border-transparent hover:border-primary-line cursor-pointer group"
                        >
                          <div className="flex items-center gap-4">
                            <div className="w-12 h-12 rounded-full bg-white shadow-sm flex items-center justify-center text-xl select-none">
                              {cat.emoji}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <h4 className="font-bold text-gray-800">{meal.mealName}</h4>
                                <span className={`text-2xs px-2.5 py-0.5 rounded-full font-bold select-none ${cat.bg}`}>
                                  {cat.label}
                                </span>
                              </div>
                              <p className="text-sm text-gray-500 mt-0.5">{meal.grams > 0 ? t("meal.unit.grams", { grams: String(meal.grams) }) : tc("meal.optional")}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-4">
                            <div className="text-right">
                              <p className="font-bold text-gray-800">{meal.calories > 0 ? t("meal.unit.calories", { calories: String(meal.calories) }) : tc("meal.optional")}</p>
                              <p className="text-xs text-gray-400 mt-0.5">{format(parseISO(meal.eatenAt), "HH:mm")}</p>
                            </div>
                            <div className="flex items-center gap-1">
                              <IconButton
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEditMeal(meal);
                                }}
                                label={t("meal.editMeal")}
                              >
                                <Pencil className="h-5 w-5" />
                              </IconButton>
                              <IconButton
                                onClick={(e) => {
                                  e.stopPropagation();
                                  deleteMeal(meal.id);
                                }}
                                label={t("meal.deleteMeal")}
                              >
                                <Trash2 className="h-5 w-5" />
                              </IconButton>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Charts (last 7 days) */}
            <div className="lg:col-span-1">
              <div className="bg-white rounded-3xl p-6 shadow-sm border border-gray-100 h-full flex flex-col">
                <h3 className="text-gray-800 font-semibold mb-4 text-sm">{t("meal.chartTitle")}</h3>
                <div className="flex-1 min-h-[200px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData}>
                      <defs>
                        <linearGradient id="colorCal" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={colors.primary} stopOpacity={0.3}/>
                          <stop offset="95%" stopColor={colors.primary} stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fill: colors.inkSubtle }} />
                      <ChartTooltip 
                        contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                      />
                      <Area type="monotone" dataKey="calories" stroke={colors.primary} strokeWidth={3} fillOpacity={1} fill="url(#colorCal)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
            </div>
          </div>
        </div>
      )}

      {/* MONTH VIEW CALENDAR */}
      {activeView === "month" && (
        <div className="bg-white rounded-4xl p-6 shadow-sm border border-gray-100 space-y-6">
          {/* Calendar Month Header */}
          <div className="flex items-center justify-between pb-4 border-b border-gray-50">
            <h2 className="text-xl font-bold text-gray-800 capitalize flex items-center gap-2">
              <Calendar className="h-5 w-5 text-primary" />
              {t("meal.monthTitle", { monthYear: formatDate(selectedDate, "MM / yyyy") })}
            </h2>
            <div className="flex gap-2">
              <IconButton onClick={() => setSelectedDate(subMonths(selectedDate, 1))} label={t("meal.previousMonth")}>
                <ChevronLeft className="h-5 w-5" />
              </IconButton>
              <Button variant="secondary" size="sm" onClick={() => setSelectedDate(new Date())}>
                {tc("period.today")}
              </Button>
              <IconButton onClick={() => setSelectedDate(addMonths(selectedDate, 1))} label={t("meal.nextMonth")}>
                <ChevronRight className="h-5 w-5" />
              </IconButton>
            </div>
          </div>

          <MonthGrid
            days={daysInMonth}
            month={selectedDate}
            cellClassName="min-h-[110px]"
            listClassName="space-y-1 max-h-[80px]"
            onDayClick={handleMonthDayClick}
            renderDayItems={(day) =>
              meals.filter(m => isSameDay(parseISO(m.eatenAt), day)).map(meal => {
                const cat = getCategoryDetails(meal.note);
                return (
                  <div 
                    key={meal.id}
                    onClick={(e) => { e.stopPropagation(); setSelectedMealForDetails(meal); }}
                    className={`text-3xs font-bold p-1 rounded-lg truncate flex items-center gap-1 ${cat.bg} hover:brightness-95`}
                  >
                    <span>{cat.emoji}</span>
                    <span className="truncate flex-1">{meal.mealName}</span>
                    {meal.calories > 0 && <span className="opacity-80">{t("meal.unit.caloriesShort", { calories: String(meal.calories) })}</span>}
                  </div>
                );
              })
            }
          />
        </div>
      )}

      {/* WEEK & DAY VIEWS */}
      {(activeView === "week" || activeView === "day") && (
        <div className="bg-white rounded-4xl p-6 shadow-sm border border-gray-100 flex flex-col">
          {/* Calendar Navigation */}
          <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
            <h2 className="text-xl font-bold text-gray-800 capitalize flex items-center gap-2">
              <Calendar className="h-5 w-5 text-primary" />
              {activeView === "week" 
                ? t("meal.weekTitle", { monthYear: formatDate(selectedDate, "MM / yyyy") })
                : t("meal.dayTitle", { date: formatDate(selectedDate, "dd / MM / yyyy") })
              }
            </h2>
            <div className="flex gap-2">
              <IconButton
                onClick={() => setSelectedDate(prev => activeView === "week" ? subWeeks(prev, 1) : subDays(prev, 1))}
                label={activeView === "week" ? t("meal.previousWeek") : t("meal.previousDay")}
              >
                <ChevronLeft className="h-5 w-5" />
              </IconButton>
              <Button variant="secondary" size="sm" onClick={() => setSelectedDate(new Date())}>
                {tc("period.today")}
              </Button>
              <IconButton
                onClick={() => setSelectedDate(prev => activeView === "week" ? addWeeks(prev, 1) : addDays(prev, 1))}
                label={activeView === "week" ? t("meal.nextWeek") : t("meal.nextDay")}
              >
                <ChevronRight className="h-5 w-5" />
              </IconButton>
            </div>
          </div>

          {/* Hour Grid Layout */}
          <div className="overflow-x-auto">
            <div className="min-w-[600px] flex flex-col">
              <TimeGridHeader
                view={activeView}
                weekDays={weekDays}
                date={selectedDate}
                hiddenCount={hiddenHours.length}
                onShowAllHours={showAllHours}
              />

              {/* Grid Body */}
              <div className="max-h-[500px] overflow-y-auto relative scrollbar-thin">
                <div className="grid grid-cols-8 relative">
                  <HourLabels hiddenHours={hiddenHours} onHourClick={openHourMenu} />

                  {activeView === "week" ? (
                    weekDays.map((day) => (
                      <div
                        key={day.toISOString()}
                        style={{ height: `${dayColumnHeight(hiddenHours)}px` }}
                        className={`col-span-1 relative border-r border-gray-50 ${isSameDay(day, new Date()) ? "bg-purple-50/5" : ""}`}
                      >
                        {renderHourCells(day)}
                        {renderTimedMeals(day, "week")}
                      </div>
                    ))
                  ) : (
                    <div style={{ height: `${dayColumnHeight(hiddenHours)}px` }} className="col-span-7 relative">
                      {renderHourCells(selectedDate)}
                      {renderTimedMeals(selectedDate, "day")}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <MealDetailsModal
        meal={selectedMealForDetails}
        category={selectedMealForDetails && getCategoryDetails(selectedMealForDetails.note)}
        onClose={() => setSelectedMealForDetails(null)}
        onEdit={(meal) => {
          setSelectedMealForDetails(null);
          openEditMeal(meal);
        }}
        onDelete={deleteMeal}
      />

      <MealFormModal
        open={showAddModal}
        isEditing={editingMeal !== null}
        mealName={mealName}
        onMealNameChange={setMealName}
        category={category}
        onCategoryChange={selectCategory}
        mealTime={mealTime}
        onMealTimeChange={setMealTime}
        grams={grams}
        onGramsChange={setGrams}
        calories={calories}
        onCaloriesChange={setCalories}
        isSubmitting={isSubmitting}
        onSubmit={onSubmit}
        onClose={closeFormModal}
      />

      <HourContextMenu
        menu={hourMenu}
        canShowAll={hiddenHours.length > 0}
        onHide={hideHour}
        onShowAll={showAllHours}
        onClose={closeHourMenu}
      />

      <LinkedDeleteModal
        open={!!deletingMeal}
        title={t("meal.deleteConfirm.title")}
        message={t("meal.deleteConfirm.message")}
        options={
          deletingMeal?._count?.diaryPhotos
            ? [{ key: "photos", label: tCam("deleteLinkedPhotosOption", { count: String(deletingMeal._count.diaryPhotos) }) }]
            : []
        }
        onClose={() => setDeletingMeal(null)}
        onConfirm={async (selected) => {
          if (!deletingMeal) return;
          const targetId = deletingMeal.id;
          setDeletingMeal(null);
          await executeDeleteMeal(targetId, selected.has("photos"));
        }}
      />
    </div>
  );
}
