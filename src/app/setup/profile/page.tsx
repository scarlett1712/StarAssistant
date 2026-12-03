import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Screen from "@/features/profile/presentation/SetupProfileScreen";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("profile");
  return { title: t("setup.title") };
}

export default Screen;
