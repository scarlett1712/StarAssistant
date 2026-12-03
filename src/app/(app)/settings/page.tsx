import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Screen from "@/features/settings/presentation/SettingsScreen";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings");
  return { title: t("title") };
}

export default Screen;
