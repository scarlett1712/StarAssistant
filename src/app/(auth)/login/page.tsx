import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Screen from "@/features/auth/presentation/LoginScreen";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("login.title") };
}

export default Screen;
