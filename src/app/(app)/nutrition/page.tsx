import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Screen from "@/features/nutrition/presentation/NutritionScreen";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("shell");
  return { title: t("nav.nutrition") };
}

export default Screen;
