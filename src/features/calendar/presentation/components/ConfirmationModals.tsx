"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { SCOPE_BUTTON_CLASSES, ScopeChoiceModal, type ScopeChoice } from "./ScopeChoiceModal";
import type { ScheduleItemPayload } from "@/features/calendar/domain/scheduleItemPayload";

type Scope = "one" | "future" | "all";

export type DeleteConfirmState = {
  show: boolean;
  id: string;
  isTask: boolean;
  isRecurring: boolean;
} | null;

export type SaveConfirmState = {
  show: boolean;
  payload: ScheduleItemPayload;
} | null;

interface ConfirmationModalsProps {
  deleteConfirm: DeleteConfirmState;
  setDeleteConfirm: (val: DeleteConfirmState) => void;
  executeDelete: (id: string, isTask: boolean, scope: Scope) => void | Promise<void>;
  saveConfirm: SaveConfirmState;
  setSaveConfirm: (val: SaveConfirmState) => void;
  executeSave: (payload: ScheduleItemPayload, scope: Scope) => void | Promise<void>;
}

/** Keep the last non-null value so the modal content stays visible during its exit animation. */
function useRetained<T>(value: T | null): T | null {
  const [kept, setKept] = useState(value);
  if (value !== null && value !== kept) setKept(value);
  return value ?? kept;
}

export function ConfirmationModals({
  deleteConfirm,
  setDeleteConfirm,
  executeDelete,
  saveConfirm,
  setSaveConfirm,
  executeSave,
}: ConfirmationModalsProps) {
  const t = useTranslations("calendar");
  const tc = useTranslations("common");
  const shownDelete = useRetained(deleteConfirm);
  const shownSave = useRetained(saveConfirm);

  const deleteItem = shownDelete?.isTask ? t("confirmModal.itemTask") : t("confirmModal.itemEvent");
  const deleteWith = (scope: Scope) => () => {
    if (!shownDelete) return;
    executeDelete(shownDelete.id, shownDelete.isTask, scope);
    setDeleteConfirm(null);
  };
  const deleteChoices: ScopeChoice[] = shownDelete?.isRecurring
    ? [
        { key: "one", label: t("confirmModal.deleteOne"), variant: "primary", className: SCOPE_BUTTON_CLASSES.one, onSelect: deleteWith("one") },
        { key: "future", label: t("confirmModal.deleteFuture"), variant: "primary", className: SCOPE_BUTTON_CLASSES.future, onSelect: deleteWith("future") },
        { key: "all", label: t("confirmModal.deleteAll"), variant: "primary", className: SCOPE_BUTTON_CLASSES.all, onSelect: deleteWith("all") },
      ]
    : [{ key: "all", label: tc("action.confirmDelete"), variant: "danger", onSelect: deleteWith("all") }];

  const saveWith = (scope: Scope) => () => {
    if (!shownSave) return;
    executeSave(shownSave.payload, scope);
    setSaveConfirm(null);
  };
  const saveChoices: ScopeChoice[] = [
    { key: "one", label: t("confirmModal.saveOne"), variant: "primary", className: SCOPE_BUTTON_CLASSES.one, onSelect: saveWith("one") },
    { key: "future", label: t("confirmModal.saveFuture"), variant: "primary", className: SCOPE_BUTTON_CLASSES.future, onSelect: saveWith("future") },
    { key: "all", label: t("confirmModal.saveAll"), variant: "primary", className: SCOPE_BUTTON_CLASSES.all, onSelect: saveWith("all") },
  ];

  return (
    <>
      <ScopeChoiceModal
        open={!!deleteConfirm?.show}
        onClose={() => setDeleteConfirm(null)}
        title={t("confirmModal.deleteTitle", { item: deleteItem })}
        message={
          shownDelete?.isRecurring
            ? t("confirmModal.deleteRecurringMessage")
            : t("confirmModal.deleteMessage", { item: deleteItem })
        }
        choices={deleteChoices}
      />
      <ScopeChoiceModal
        open={!!saveConfirm?.show}
        onClose={() => setSaveConfirm(null)}
        title={t("confirmModal.saveTitle")}
        message={t("confirmModal.saveMessage")}
        choices={saveChoices}
      />
    </>
  );
}
