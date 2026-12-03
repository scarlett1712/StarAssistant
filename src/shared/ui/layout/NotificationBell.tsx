import { useState, useRef } from "react";
import { useTranslations } from "next-intl";
import { Bell } from "lucide-react";
import { AnimatePresence } from "framer-motion";
import { DeviceNotificationStatus } from "@/shared/ui/layout/DeviceNotificationStatus";
import { useDeviceNotifications } from "@/shared/ui/layout/hooks/useDeviceNotifications";
import { useNotificationLog } from "@/shared/ui/layout/hooks/useNotificationLog";
import { useClickOutside } from "@/shared/client/hooks";

interface NotificationBellProps {
  deviceNotifications: ReturnType<typeof useDeviceNotifications>;
}

export function NotificationBell({ deviceNotifications }: NotificationBellProps) {
  const tShell = useTranslations("shell");
  const { notifications, markAsRead, markAllAsRead, clearAll: clearAllNotifs } = useNotificationLog();
  const [showNotifDropdown, setShowNotifDropdown] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  useClickOutside(notifRef, () => setShowNotifDropdown(false), showNotifDropdown);
  const unreadCount = notifications.filter((n) => !n.read).length;
  return (
    <div ref={notifRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setShowNotifDropdown(!showNotifDropdown)}
        aria-expanded={showNotifDropdown}
        aria-haspopup="dialog"
        // The count is part of the name. A visible badge that a screen reader never announced was invisible to it.
        aria-label={unreadCount > 0 ? tShell("notifications.ariaWithCount", { count: String(unreadCount) }) : tShell("notifications.aria")}
        className="relative rounded-full bg-surface p-2 text-fg-muted shadow-sm hover:text-fg-accent border border-edge-soft hover:bg-surface-accent transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-action"
      >
        <Bell aria-hidden="true" className="h-4.5 w-4.5" />
        {unreadCount > 0 && (
          <span aria-hidden="true" className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-danger-action text-4xs font-bold text-white">
            {unreadCount}
          </span>
        )}
      </button>
      <AnimatePresence>
        {showNotifDropdown && (
          <>
            <div
              role="region"
              aria-label={tShell("notifications.title")}
              className="absolute right-0 top-full mt-2 w-[calc(100vw-3rem)] max-w-xs sm:w-80 overflow-hidden rounded-3xl border border-edge-soft bg-surface/95 p-4 shadow-2xl backdrop-blur-md z-[200]"
            >
              <div className="flex items-center justify-between border-b border-edge-soft pb-2 mb-3">
                <p className="text-sm font-black text-fg-strong">{tShell("notifications.title")}</p>
                <div className="flex gap-2">
                  {notifications.filter(n => !n.read).length > 0 && (
                    <button
                      onClick={markAllAsRead}
                      className="text-2xs font-bold text-fg-accent hover:underline"
                    >
                      {tShell("notifications.markAllRead")}
                    </button>
                  )}
                  <button
                    onClick={clearAllNotifs}
                    className="text-2xs font-bold text-danger-text hover:underline"
                  >
                    {tShell("notifications.clearAll")}
                  </button>
                </div>
              </div>

              <div className="max-h-64 overflow-y-auto space-y-2 scrollbar-thin">
                {notifications.length === 0 ? (
                  <p className="text-xs text-fg-muted text-center py-6">{tShell("notifications.empty")}</p>
                ) : (
                  notifications.map((n) => (
                    // A button, so it can be focused and activated with Enter or Space. It was a div with a click
                    // handler, which a keyboard user could not use to mark a notification as read.
                    <button
                      type="button"
                      key={n.id}
                      onClick={() => markAsRead(n.id)}
                      aria-label={n.read ? undefined : `${tShell("notifications.unread")}: ${n.title}. ${n.message}`}
                      className={`block w-full p-3 rounded-2xl border transition-all text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-action ${
                        n.read
                          ? "bg-surface-sunken/50 border-edge-soft/50 text-fg-muted"
                          : "bg-surface-accent/30 border-edge-soft/50 text-fg-strong hover:bg-surface-accent/50"
                      }`}
                    >
                      <div className="flex justify-between items-start gap-2">
                        <span className="text-caption font-black text-fg-accent">
                          {n.title}
                        </span>
                        <span className="text-3xs text-fg-muted shrink-0 mt-0.5">{n.timestamp}</span>
                      </div>
                      <p className="text-xs font-bold mt-1 line-clamp-2 leading-relaxed">{n.message}</p>
                    </button>
                  ))
                )}
              </div>

              <DeviceNotificationStatus {...deviceNotifications} />
            </div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
