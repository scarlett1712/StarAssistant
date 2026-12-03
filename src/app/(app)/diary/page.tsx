import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Screen from "@/features/diary/presentation/DiaryScreen";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("shell");
  return { title: t("nav.diary") };
}

export default Screen;
