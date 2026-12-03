import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { IconButton } from "@/shared/ui/components";
import { isRouteActive } from "@/shared/config/routes";
import { sidebarLinks } from "@/shared/ui/layout/sidebarLinks";
import { UserMenu } from "@/shared/ui/layout/UserMenu";

interface SidebarProps {
  isCollapsed: boolean;
  onToggle: () => void;
  userAvatar: string | null;
  onProfile: () => void;
  onPassword: () => void;
  onSignOut: () => void;
}

export function Sidebar({ isCollapsed, onToggle, userAvatar, onProfile, onPassword, onSignOut }: SidebarProps) {
  const tShell = useTranslations("shell");
  const tApp = useTranslations("app");
  const pathname = usePathname();
  return (
    <aside className={`border-r border-white/20 bg-surface/40 transition-all duration-300 hidden md:flex flex-col ${isCollapsed ? "w-24 p-4" : "w-64 p-8"}`}>
      <div className="flex h-full flex-col">
        {/* Logo/Brand */}
        <div className="mb-12 flex items-center justify-between px-2">
          {/* The brand is a name, not a section heading. As an h2 it came before the page's h1 in the outline. */}
          {!isCollapsed && (
            <p className="text-2xl font-black tracking-tight text-fg-accent transition-all">{tApp("name")}</p>
          )}
          {isCollapsed && (
            <p aria-hidden="true" className="text-2xl font-black tracking-tight text-fg-accent transition-all">{tShell("sidebar.collapsedLogo")}</p>
          )}
          <IconButton
            onClick={onToggle}
            label={isCollapsed ? tShell("sidebar.expandAria") : tShell("sidebar.collapseAria")}
            title={isCollapsed ? tShell("sidebar.expand") : tShell("sidebar.collapse")}
          >
            {isCollapsed ? <ChevronRight className="h-5 w-5" /> : <ChevronLeft className="h-5 w-5" />}
          </IconButton>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-3" aria-label={tShell("a11y.mainNavigation")}>
          {sidebarLinks.map((link) => {
            const Icon = link.icon;
            const isActive = isRouteActive(pathname, link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`group relative flex items-center gap-4 rounded-2xl py-3.5 text-sm font-bold transition-all ${
                  isCollapsed ? "justify-center px-0" : "px-4"
                } ${
                  isActive
                    ? "bg-surface text-fg-accent shadow-sm"
                    : "text-fg-muted hover:bg-surface/50 hover:text-fg-accent"
                }`}
                title={isCollapsed ? tShell(link.labelKey) : ""}
                // A collapsed link shows only an icon, so give it a name. aria-current tells a screen reader which
                // page is open: the colour that shows it to sighted users is not announced.
                aria-label={isCollapsed ? tShell(link.labelKey) : undefined}
                aria-current={isActive ? "page" : undefined}
              >
                <Icon aria-hidden="true" className={`h-5 w-5 shrink-0 ${isActive ? "text-fg-accent" : "text-fg-subtle group-hover:text-fg-accent"}`} />
                {!isCollapsed && <span>{tShell(link.labelKey)}</span>}
              </Link>
            );
          })}
        </nav>
        <UserMenu isCollapsed={isCollapsed} userAvatar={userAvatar} onProfile={onProfile} onPassword={onPassword} onSignOut={onSignOut} />
      </div>
    </aside>
  );
}
