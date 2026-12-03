import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Screen from "@/features/water/presentation/SetupWaterScreen";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("water");
  return { title: t("setup.title") };
}

export default Screen;
