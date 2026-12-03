import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Screen from "@/features/calendar/presentation/CalendarScreen";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("shell");
  return { title: t("nav.calendar") };
}

export default Screen;
