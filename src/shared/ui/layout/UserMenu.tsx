import Link from "next/link";
import { useSession } from "next-auth/react";
import { useState, useRef } from "react";
import { useTranslations } from "next-intl";
import { LogOut, User as UserIcon, Settings } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { ROUTES } from "@/shared/config/routes";
import { useClickOutside } from "@/shared/client/hooks";

interface UserMenuProps {
  isCollapsed: boolean;
  userAvatar: string | null;
  onProfile: () => void;
  onPassword: () => void;
  onSignOut: () => void;
}

export function UserMenu({ isCollapsed, userAvatar, onProfile, onSignOut }: UserMenuProps) {
  const tShell = useTranslations("shell");
  const tSettings = useTranslations("settings");
  const tc = useTranslations("common");
  const { data: session } = useSession();
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  useClickOutside(userMenuRef, () => setUserMenuOpen(false), userMenuOpen);
  return (
    <div ref={userMenuRef} className="relative mt-auto pt-8">
      <AnimatePresence>
        {userMenuOpen && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            role="menu"
            aria-label={tShell("sidebar.userMenu")}
            className="absolute bottom-[calc(100%-20px)] left-0 w-full overflow-hidden rounded-3xl border border-white/50 bg-surface/90 p-2 shadow-2xl backdrop-blur-md z-[200]"
          >
            <button
              role="menuitem"
              aria-label={isCollapsed ? tShell("sidebar.profile") : undefined}
              onClick={() => { onProfile(); setUserMenuOpen(false); }}
              className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-sm font-bold text-fg-secondary hover:bg-surface-accent hover:text-fg-accent transition-all cursor-pointer"
            >
              <UserIcon className="h-4 w-4 shrink-0" />
              {!isCollapsed && <span>{tShell("sidebar.profile")}</span>}
            </button>
            <Link
              href={ROUTES.settings}
              role="menuitem"
              aria-label={isCollapsed ? tSettings("menuLabel") : undefined}
              onClick={() => setUserMenuOpen(false)}
              className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-sm font-bold text-fg-secondary hover:bg-surface-accent hover:text-fg-accent transition-all cursor-pointer"
            >
              <Settings className="h-4 w-4 shrink-0 text-fg-accent" />
              {!isCollapsed && <span>{tSettings("menuLabel")}</span>}
            </Link>
            <button
              role="menuitem"
              aria-label={isCollapsed ? tShell("sidebar.signOut") : undefined}
              onClick={onSignOut}
              className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-sm font-bold text-danger-text hover:bg-red-50 transition-all cursor-pointer"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              {!isCollapsed && <span>{tShell("sidebar.signOut")}</span>}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* A real button: it can be focused and opened with Enter or Space. It was a div with a click handler, so a
          keyboard user could not reach Profile, Settings or Sign out at all. */}
      <button
        id="tour-user-profile"
        type="button"
        aria-haspopup="menu"
        aria-expanded={userMenuOpen}
        aria-label={isCollapsed ? tShell("sidebar.userMenu") : undefined}
        onClick={() => setUserMenuOpen(!userMenuOpen)}
        className={`flex w-full cursor-pointer items-center gap-3 rounded-3xl text-left text-white shadow-lg transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-action focus-visible:ring-offset-2 ${
          isCollapsed ? "justify-center p-3" : "p-4"
        } ${userMenuOpen ? "bg-primary-ink" : "bg-primary-action hover:bg-primary-action-hover"}`}
      >
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/20 overflow-hidden">
          {userAvatar ? (
            // eslint-disable-next-line @next/next/no-img-element -- the avatar needs the session cookie, which the next/image optimizer does not send
            <img src={userAvatar} alt={tShell("sidebar.avatarAlt")} className="h-full w-full object-cover" />
          ) : (
            <UserIcon className="h-5 w-5" />
          )}
        </div>
        {!isCollapsed && (
          <div className="flex-1 overflow-hidden">
            <p className="truncate text-sm font-bold">{session?.user?.name || tc("app.defaultUserName")}</p>
            <p className="truncate text-xs opacity-70">{tc("app.defaultUserName")}</p>
          </div>
        )}
      </button>
    </div>
  );
}
