import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Screen from "@/features/notifications/presentation/SetupNotificationsScreen";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("notifications");
  return { title: t("setup.title") };
}

export default Screen;
