import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Screen from "@/features/budget/presentation/BudgetScreen";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("shell");
  return { title: t("nav.budget") };
}

export default Screen;
