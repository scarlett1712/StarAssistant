"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import { Camera, ImagePlus, RefreshCw, RotateCcw, UtensilsCrossed, Wallet, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { API_ROUTES, withQuery } from "@/shared/config/routes";
import { apiErrorMessage, apiRequest } from "@/shared/client/api";
import { notifyDataChanged } from "@/shared/client/cacheSync";
import { resizeImageToDataUrl } from "@/shared/client/image";
import { MEAL_CATEGORIES, MEAL_CATEGORY_KEYS } from "@/features/nutrition/domain/mealCategories";
import { AccountSelect } from "@/features/budget/presentation/components/AccountSelect";
import { CategorySelect } from "@/features/budget/presentation/components/CategorySelect";
import { TransactionTypeSelector } from "@/features/budget/presentation/components/TransactionTypeSelector";
import type { Account, Category, Transaction } from "@/features/budget/presentation/types";
import { formatShortCurrencyTag, toLocalDateKey } from "@/features/diary/domain/diaryDate";
import { Button, Field, Modal, SegmentedControl, TextInput, useToast } from "@/shared/ui/components";
import type { DiaryPhoto } from "../types";
import {
  buildPhotoPayload,
  diaryCaptureReducer,
  setField,
  initialDiaryCaptureState,
  type DiaryCaptureState,
  type RecentMeal,
} from "../diaryCaptureState";
import { PHOTO_JPEG_QUALITY, PHOTO_MAX_PX, useCameraStream } from "../useCameraStream";

interface DiaryCaptureModalProps {
  open: boolean;
  dateKey?: string;
  onClose: () => void;
  onSaved: (photo: DiaryPhoto) => void;
}

export function DiaryCaptureModal({ open, dateKey, onClose, onSaved }: DiaryCaptureModalProps) {
  const t = useTranslations("diary.camera");
  const tc = useTranslations("common");
  const tBudget = useTranslations("budget");
  const toast = useToast();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [state, dispatch] = useReducer(diaryCaptureReducer, undefined, () => initialDiaryCaptureState(new Date()));
  const {
    imageData, caption, activePanel, mealMode, txMode,
    linkedMeal, pendingNewMeal, linkedTx, pendingNewTx,
    mealName, mealCategory, mealTime, mealGrams, mealCalories,
    txType, txAmount, txFromAccountId, txToAccountId, txCategoryId, txDate, txNote, txMenu,
  } = state;
  /** Set one field of the dialog's state. */
  const set = <K extends keyof DiaryCaptureState>(field: K, value: DiaryCaptureState[K]) => dispatch(setField(field, value));

  const [isSaving, setIsSaving] = useState(false);

  // The camera runs while the dialog is open and no photo has been taken yet.
  const { videoRef, facingMode, cameraError, switchCamera, takePhoto, stopCamera } = useCameraStream({ active: open && !imageData });

  // Recent items & budget metadata
  const [recentMeals, setRecentMeals] = useState<RecentMeal[]>([]);
  const [recentTxs, setRecentTxs] = useState<Transaction[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  useEffect(() => {
    if (!open) return;

    const now = new Date();
    apiRequest<RecentMeal[]>(API_ROUTES.meals.root)
      .then((list) => setRecentMeals(list.slice(0, 15)))
      .catch(() => undefined);

    apiRequest<{
      accounts: Account[];
      categories: Category[];
      transactions: Transaction[];
    }>(withQuery(API_ROUTES.budget.root, { year: now.getFullYear(), month: now.getMonth() + 1 }))
      .then((data) => {
        const accs = data.accounts ?? [];
        setAccounts(accs);
        setCategories(data.categories ?? []);
        setRecentTxs((data.transactions ?? []).slice(0, 15));
        dispatch({ type: "seedAccounts", accounts: accs });
      })
      .catch(() => undefined);
  }, [open]);

  const handleClose = () => {
    stopCamera();
    dispatch({ type: "reset" });
    onClose();
  };

  const handleTakePhoto = () => {
    const photo = takePhoto();
    if (!photo) return;
    set("imageData", photo);
    stopCamera();
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !file.type.startsWith("image/")) return;
    try {
      const compressed = await resizeImageToDataUrl(file, PHOTO_MAX_PX, PHOTO_JPEG_QUALITY);
      set("imageData", compressed);
      stopCamera();
    } catch {
      toast.error(t("photoSaveFailed"));
    }
  };

  const applyPendingMeal = () => dispatch({ type: "applyMeal", now: new Date() });
  const applyPendingTx = () => dispatch({ type: "applyTx", now: new Date() });

  const handleSave = async () => {
    if (!imageData || isSaving) return;
    setIsSaving(true);
    try {
      const targetDateKey = dateKey || toLocalDateKey(new Date());
      const saved = await apiRequest<DiaryPhoto>(API_ROUTES.diary.photos, {
        method: "POST",
        body: buildPhotoPayload(state, targetDateKey),
      });
      notifyDataChanged("diary");
      if (pendingNewMeal) notifyDataChanged("meals");
      if (pendingNewTx) notifyDataChanged("budget");
      toast.success(t("photoSaved"));
      onSaved(saved);
      handleClose();
    } catch (err) {
      toast.error(apiErrorMessage(err, t("photoSaveFailed")));
    } finally {
      setIsSaving(false);
    }
  };

  const mealCategoryOptions = MEAL_CATEGORY_KEYS.map((key) => ({
    value: MEAL_CATEGORIES[key] as string,
    label: tc(`meal.${key}`),
  }));

  const mealTagPreview = linkedMeal
    ? linkedMeal.note
      ? tc(`meal.${linkedMeal.note}` as "meal.breakfast")
      : linkedMeal.mealName
    : pendingNewMeal
      ? tc(`meal.${pendingNewMeal.note}` as "meal.breakfast")
      : null;

  const txTagPreview = linkedTx
    ? formatShortCurrencyTag(linkedTx.amount, linkedTx.type)
    : pendingNewTx
      ? formatShortCurrencyTag(pendingNewTx.amount, pendingNewTx.type)
      : null;

  const txTypeLabel = (type: Transaction["type"]) => {
    if (type === "INCOME") return tc("budget.income");
    if (type === "EXPENSE") return tc("budget.expense");
    return tBudget("quickActions.transferAction");
  };

  const filteredCategories = categories.filter((c) => c.type === txType);

  return (
    <Modal open={open} onClose={handleClose} title={t("title")} size="lg">
      <div className="space-y-4">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileSelected}
        />

        {/* Camera / Locket Photo Frame */}
        <div className="relative aspect-square w-full overflow-hidden rounded-3xl bg-gray-900 shadow-inner">
          {imageData ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageData} alt="Preview" className="h-full w-full object-cover" />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/45" />

              {mealTagPreview && (
                <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-xs font-bold text-white backdrop-blur-md">
                  <UtensilsCrossed className="h-3 w-3" />
                  {mealTagPreview}
                </span>
              )}

              {txTagPreview && (
                <span className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-full bg-rose-600/85 px-2.5 py-1 text-xs font-bold text-white backdrop-blur-md">
                  <Wallet className="h-3 w-3" />
                  {txTagPreview}
                </span>
              )}

              {/* Bottom-center note overlay input */}
              <div className="absolute inset-x-4 bottom-3 flex justify-center">
                <input
                  type="text"
                  value={caption}
                  onChange={(e) => set("caption", e.target.value)}
                  maxLength={200}
                  placeholder={t("captionPlaceholder")}
                  className="w-full rounded-full bg-black/55 px-4 py-2 text-center text-sm font-semibold text-white placeholder:text-white/70 backdrop-blur-md outline-none ring-1 ring-white/25 focus:ring-primary"
                />
              </div>
            </>
          ) : cameraError ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-white/80">
              <Camera className="h-10 w-10 text-white/50" />
              <p className="text-sm">{t("cameraUnavailable")}</p>
              <Button variant="primary" size="sm" icon={<ImagePlus className="h-4 w-4" />} onClick={() => fileInputRef.current?.click()}>
                {t("uploadFromDevice")}
              </Button>
            </div>
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`h-full w-full object-cover ${facingMode === "user" ? "-scale-x-100" : ""}`}
            />
          )}
        </div>

        {/* Camera Controls or Preview Controls */}
        {!imageData ? (
          <div className="flex items-center justify-between gap-3">
            <Button
              variant="secondary"
              size="sm"
              icon={<ImagePlus className="h-4 w-4" />}
              onClick={() => fileInputRef.current?.click()}
            >
              {t("uploadFromDevice")}
            </Button>
            {!cameraError && (
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<RefreshCw className="h-4 w-4" />}
                  onClick={switchCamera}
                >
                  {t("switchCamera")}
                </Button>
                <Button variant="primary" size="sm" icon={<Camera className="h-4 w-4" />} onClick={handleTakePhoto}>
                  {t("takePhoto")}
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {/* +Bữa ăn / +Xèng / Retake bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => dispatch({ type: "togglePanel", panel: "meal" })}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    linkedMeal || pendingNewMeal || activePanel === "meal"
                      ? "bg-primary text-white shadow-sm"
                      : "bg-primary-soft text-primary-ink hover:bg-primary-tint"
                  }`}
                >
                  <UtensilsCrossed className="h-3.5 w-3.5" />
                  {t("addMeal")}
                </button>
                <button
                  type="button"
                  onClick={() => dispatch({ type: "togglePanel", panel: "budget" })}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    linkedTx || pendingNewTx || activePanel === "budget"
                      ? "bg-primary text-white shadow-sm"
                      : "bg-primary-soft text-primary-ink hover:bg-primary-tint"
                  }`}
                >
                  <Wallet className="h-3.5 w-3.5" />
                  {t("addBudget")}
                </button>
              </div>
              <Button variant="ghost" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => set("imageData", null)}>
                {t("retake")}
              </Button>
            </div>

            {/* Inline Meal drawer */}
            {activePanel === "meal" && (
              <div className="space-y-3 rounded-2xl border border-gray-100 bg-gray-50 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-700">{t("linkMealTitle")}</span>
                  {(linkedMeal || pendingNewMeal) && (
                    <button
                      type="button"
                      onClick={() => dispatch({ type: "removeMealLink" })}
                      className="inline-flex items-center gap-1 text-2xs font-bold text-danger"
                    >
                      <X className="h-3 w-3" /> {t("removeLink")}
                    </button>
                  )}
                </div>
                <SegmentedControl
                  size="sm"
                  options={[
                    { value: "new", label: t("modeNew") },
                    { value: "existing", label: t("modeExisting") },
                  ]}
                  value={mealMode}
                  onChange={(mode) => set("mealMode", mode)}
                />
                {mealMode === "new" ? (
                  <div className="space-y-3">
                    <TextInput
                      placeholder={tc("mealForm.namePlaceholder")}
                      value={mealName}
                      onChange={(e) => set("mealName", e.target.value)}
                    />
                    <SegmentedControl
                      size="sm"
                      options={mealCategoryOptions}
                      value={mealCategory}
                      onChange={(category) => dispatch({ type: "selectMealCategory", category })}
                    />
                    <Field label={tc("mealForm.eatenAt")}>
                      <TextInput type="time" value={mealTime} onChange={(e) => set("mealTime", e.target.value)} />
                    </Field>
                    <div className="flex gap-2">
                      <TextInput
                        type="number"
                        placeholder={tc("mealForm.grams")}
                        value={mealGrams}
                        onChange={(e) => set("mealGrams", e.target.value)}
                        className="w-1/2"
                      />
                      <TextInput
                        type="number"
                        placeholder={tc("mealForm.calories")}
                        value={mealCalories}
                        onChange={(e) => set("mealCalories", e.target.value)}
                        className="w-1/2"
                      />
                    </div>
                    <Button size="sm" fullWidth onClick={applyPendingMeal} disabled={!mealName.trim()}>
                      {tc("action.confirm")}
                    </Button>
                  </div>
                ) : recentMeals.length === 0 ? (
                  <p className="py-2 text-center text-xs text-gray-400">{t("noExistingMeals")}</p>
                ) : (
                  <div className="max-h-36 space-y-1 overflow-y-auto">
                    {recentMeals.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => dispatch({ type: "linkMeal", meal: m })}
                        className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition ${
                          linkedMeal?.id === m.id ? "bg-primary-soft ring-1 ring-primary" : "bg-white hover:bg-primary-soft"
                        }`}
                      >
                        <span className="font-bold text-gray-800 truncate">{m.mealName}</span>
                        <span className="text-primary font-bold">{m.calories} {tc("unit.kcal")}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Inline Budget drawer */}
            {activePanel === "budget" && (
              <div className="space-y-3 rounded-2xl border border-gray-100 bg-gray-50 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-700">{t("linkBudgetTitle")}</span>
                  {(linkedTx || pendingNewTx) && (
                    <button
                      type="button"
                      onClick={() => dispatch({ type: "removeTxLink" })}
                      className="inline-flex items-center gap-1 text-2xs font-bold text-danger"
                    >
                      <X className="h-3 w-3" /> {t("removeLink")}
                    </button>
                  )}
                </div>
                <SegmentedControl
                  size="sm"
                  options={[
                    { value: "new", label: t("modeNew") },
                    { value: "existing", label: t("modeExisting") },
                  ]}
                  value={txMode}
                  onChange={(mode) => set("txMode", mode)}
                />
                {txMode === "new" ? (
                  <div className="space-y-3">
                    <TransactionTypeSelector
                      value={txType}
                      onChange={(nextType) => dispatch({ type: "changeTxType", txType: nextType })}
                    />
                    <Field label={tBudget("transactionModal.amount")}>
                      <TextInput
                        type="number"
                        placeholder="0"
                        value={txAmount}
                        onChange={(e) => set("txAmount", e.target.value)}
                      />
                    </Field>
                    {txType !== "TRANSFER" && (
                      <Field label={tBudget("transactionModal.category")}>
                        <CategorySelect
                          categories={filteredCategories}
                          value={txCategoryId}
                          open={txMenu === "category"}
                          onOpenChange={(isOpen) => set("txMenu", isOpen ? "category" : null)}
                          onChange={(id) => dispatch({ type: "pickTxOption", field: "txCategoryId", id })}
                        />
                      </Field>
                    )}
                    <div className={`grid gap-2 ${txType === "TRANSFER" ? "grid-cols-2" : "grid-cols-1"}`}>
                      {txType !== "INCOME" && (
                        <Field label={txType === "TRANSFER" ? tBudget("transactionModal.fromAccount") : tBudget("transactionModal.moneySource")}>
                          <AccountSelect
                            accounts={accounts}
                            value={txFromAccountId}
                            open={txMenu === "from"}
                            onOpenChange={(isOpen) => set("txMenu", isOpen ? "from" : null)}
                            onChange={(id) => dispatch({ type: "pickTxOption", field: "txFromAccountId", id })}
                          />
                        </Field>
                      )}
                      {txType !== "EXPENSE" && (
                        <Field label={txType === "TRANSFER" ? tBudget("transactionModal.toAccount") : tBudget("transactionModal.moneySource")}>
                          <AccountSelect
                            accounts={accounts}
                            value={txToAccountId}
                            open={txMenu === "to"}
                            onOpenChange={(isOpen) => set("txMenu", isOpen ? "to" : null)}
                            onChange={(id) => dispatch({ type: "pickTxOption", field: "txToAccountId", id })}
                          />
                        </Field>
                      )}
                    </div>
                    <Field label={tBudget("transactionModal.time")}>
                      <TextInput type="date" value={txDate} onChange={(e) => set("txDate", e.target.value)} />
                    </Field>
                    <Field label={tBudget("transactionModal.note")}>
                      <TextInput
                        placeholder={tc("budget.notePlaceholder")}
                        value={txNote}
                        onChange={(e) => set("txNote", e.target.value)}
                      />
                    </Field>
                    <Button size="sm" fullWidth onClick={applyPendingTx} disabled={!txAmount || Number(txAmount) <= 0}>
                      {tc("action.confirm")}
                    </Button>
                  </div>
                ) : recentTxs.length === 0 ? (
                  <p className="py-2 text-center text-xs text-gray-400">{t("noExistingTransactions")}</p>
                ) : (
                  <div className="max-h-36 space-y-1 overflow-y-auto">
                    {recentTxs.map((tx) => (
                      <button
                        key={tx.id}
                        type="button"
                        onClick={() => dispatch({ type: "linkTx", tx })}
                        className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition ${
                          linkedTx?.id === tx.id ? "bg-primary-soft ring-1 ring-primary" : "bg-white hover:bg-primary-soft"
                        }`}
                      >
                        <span className="font-bold text-gray-800 truncate">
                          {tx.note || tx.category?.name || txTypeLabel(tx.type)}
                        </span>
                        <span className="font-bold text-primary">{formatShortCurrencyTag(tx.amount, tx.type)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <Button fullWidth loading={isSaving} loadingText={tc("action.saving")} onClick={handleSave}>
              {t("savePhoto")}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
