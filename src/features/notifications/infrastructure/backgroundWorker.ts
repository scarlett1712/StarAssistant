import { execFile } from "child_process";
import path from "path";
import { deliverReminderBatch } from "@/features/notifications/application/notificationUseCases";

const POLL_INTERVAL_MS = 30_000;

/** Poll every 30 seconds on a persistent server without cron. ReminderNotificationLog deduplicates deliveries. */
export function startBackgroundWorker() {
  console.info("[Background Worker] Starting background worker daemon...");

  setInterval(async () => {
    try {
      // The same claim, delivery and retry rules as the cron job. Each reminder also pops a desktop notice.
      await deliverReminderBatch(new Date(), undefined, (reminder) =>
        triggerNotification(reminder.notice.title, reminder.notice.message),
      );
    } catch (e) {
      console.error("[Background Worker] Error checking notifications:", e);
    }
  }, POLL_INTERVAL_MS);
}

/** PowerShell toast on Windows development machines. */
function triggerNotification(title: string, message: string) {
  if (process.platform !== "win32" || process.env.NODE_ENV === "production" || process.env.VERCEL) {
    return;
  }

  const scriptPath = path.join(process.cwd(), "src/features/notifications/infrastructure/notify.ps1");

  // The title and message come from what users type (a task name, an event title). Passing them as separate arguments
  // means they are data, never part of a command line, so no character in them can be run as a command. Building one
  // string for a shell and stripping a few "dangerous" characters is a blocklist, and blocklists miss things.
  execFile(
    "powershell",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath, "-Title", title, "-Message", message],
    { windowsHide: true, timeout: 15_000 },
    (error) => {
      if (error) {
        console.error(`[Background Worker] Notification failed: ${error.message}`);
      }
    },
  );
}
