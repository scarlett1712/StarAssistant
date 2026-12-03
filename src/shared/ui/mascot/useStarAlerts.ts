import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { API_ROUTES } from "@/shared/config/routes";
import { notifyDataChanged } from "@/shared/client/cacheSync";
import { onStarNotification } from "@/shared/client/appEvents";
import { apiErrorMessage, apiRequest } from "@/shared/client/api";
import { useToast } from "@/shared/ui/components";

export type PortionOption = {
  label: string;
  value: string;
};

export type AlertPayload = {
  message: string;
  type: string;
  amountMl?: number;
  slotId?: string;
  mealId?: string;
  mealName?: string;
  portions?: PortionOption[];
};

/** Dismiss the calorie estimate notification after 2.5 seconds. */
const ESTIMATE_ALERT_CLOSE_MS = 2500;

/** Water and task reminders close themselves after 2 minutes if nobody answers. */
const REMINDER_AUTO_CLOSE_MS = 120_000;

/**
 * The mascot's notifications: reminders to drink water, tasks coming due, and the question "how big was that portion?"
 * after a meal is logged. Owns the alert being shown, the portion text the user is typing, and the two actions an alert
 * can trigger (log water, estimate calories).
 */
export function useStarAlerts() {
  const tShell = useTranslations("shell");
  const tc = useTranslations("common");
  const toast = useToast();
  const [alert, setAlert] = useState<AlertPayload | null>(null);
  const [customPortion, setCustomPortion] = useState("");

  useEffect(() => {
    if (!alert) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the portion input when the alert closes
      setCustomPortion("");
    }
  }, [alert]);

  // Increment alertVersion for each notification so an older asynchronous result cannot replace a newer alert.
  const alertVersion = useRef(0);
  const autoCloseTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(autoCloseTimer.current), []);

  /** Show `next` (or close the alert with null) and return its version number. */
  const showAlert = (next: AlertPayload | null) => {
    alertVersion.current += 1;
    clearTimeout(autoCloseTimer.current);
    setAlert(next);
    return alertVersion.current;
  };

  // Listen to global notifications
  useEffect(() => {
    const handleNotification = async (payload: AlertPayload) => {
      if (payload.type === "meal-estimate" && payload.mealName && payload.mealId) {
        // Show loading state first!
        const version = showAlert({
          type: "meal-estimate-loading",
          message: tShell("mascot.mealLoading", { mealName: payload.mealName }),
          mealId: payload.mealId,
          mealName: payload.mealName,
        });

        try {
          const data = await apiRequest<{ portions: AlertPayload["portions"] }>(API_ROUTES.meals.suggestPortions, {
            method: "POST",
            body: { mealName: payload.mealName },
          });
          if (version === alertVersion.current) {
            setAlert({
              type: "meal-estimate",
              message: tShell("mascot.mealAskPortion", { mealName: payload.mealName }),
              mealId: payload.mealId,
              mealName: payload.mealName,
              portions: data.portions,
            });
          }
          return;
        } catch (err) {
          console.error("Failed to fetch portions:", err);
        }
        if (version !== alertVersion.current) return;

        // Fallback standard options if fetch fails
        setAlert({
          type: "meal-estimate",
          message: tShell("mascot.mealAskPortionFallback", { mealName: payload.mealName }),
          mealId: payload.mealId,
          mealName: payload.mealName,
          portions: [
            { label: tShell("mascot.portionSmall"), value: "small" },
            { label: tShell("mascot.portionMedium"), value: "medium" },
            { label: tShell("mascot.portionLarge"), value: "large" },
          ],
        });
      } else {
        const version = showAlert(payload);
        if (payload.type === "water" || payload.type === "task") {
          autoCloseTimer.current = setTimeout(() => {
            if (version === alertVersion.current) {
              setAlert(null);
            }
          }, REMINDER_AUTO_CLOSE_MS);
        }
      }
    };

    return onStarNotification((detail) => void handleNotification(detail));
  }, [tShell]);

  const handleLogWater = async (amountMl: number) => {
    try {
      await apiRequest(API_ROUTES.water, { method: "POST", body: { amountMl } });
      // Refresh open screens and clear the water cache.
      notifyDataChanged("water");
      toast.success(tc("water.loggedNotice", { amountMl: String(amountMl) }));
    } catch (e) {
      toast.error(apiErrorMessage(e, tShell("mascot.waterLogFailed")));
    } finally {
      showAlert(null);
    }
  };

  const handleEstimateMeal = async (mealId: string, portionLabel: string, portionValue: string) => {
    const version = showAlert({ type: "info", message: tShell("mascot.estimating") });
    try {
      const data = await apiRequest<{ success?: boolean; explanation?: string }>(API_ROUTES.meals.estimate, {
        method: "POST",
        body: { mealId, portionLabel, portionValue },
      });
      if (version !== alertVersion.current) return;
      if (!data.success) {
        showAlert(null);
        return;
      }
      const msg = data.explanation || tShell("mascot.estimated");
      setAlert({ type: "info", message: msg });
      notifyDataChanged("meals");
      toast.success(msg);
      autoCloseTimer.current = setTimeout(() => setAlert(null), ESTIMATE_ALERT_CLOSE_MS);
    } catch (e) {
      if (version !== alertVersion.current) return;
      showAlert(null);
      toast.error(apiErrorMessage(e, tShell("mascot.estimateFailed")));
    }
  };

  return { alert, customPortion, setCustomPortion, showAlert, handleLogWater, handleEstimateMeal };
}
