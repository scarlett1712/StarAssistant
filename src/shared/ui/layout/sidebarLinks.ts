import { LayoutDashboard, Camera, UtensilsCrossed, Wallet, Calendar, Users, MessageCircle } from "lucide-react";
import { ROUTES } from "@/shared/config/routes";

export const sidebarLinks = [
  { href: ROUTES.dashboard, labelKey: "nav.dashboard", icon: LayoutDashboard },
  { href: ROUTES.diary, labelKey: "nav.diary", icon: Camera },
  { href: ROUTES.nutrition, labelKey: "nav.nutrition", icon: UtensilsCrossed },
  { href: ROUTES.calendar, labelKey: "nav.calendar", icon: Calendar },
  { href: ROUTES.budget, labelKey: "nav.budget", icon: Wallet },
  { href: ROUTES.friends, labelKey: "nav.friends", icon: Users },
  { href: ROUTES.messages, labelKey: "nav.messages", icon: MessageCircle },
] as const;
