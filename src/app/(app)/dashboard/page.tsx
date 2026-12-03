import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Screen from "@/features/dashboard/presentation/DashboardScreen";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("shell");
  return { title: t("nav.dashboard") };
}

export default Screen;
