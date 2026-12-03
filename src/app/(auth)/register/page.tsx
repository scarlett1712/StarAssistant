import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Screen from "@/features/auth/presentation/RegisterScreen";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("register.title") };
}

export default Screen;
