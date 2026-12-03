import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Screen from "@/features/auth/presentation/ForgotPasswordScreen";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("common");
  // The screen changes its heading by step, so the tab names the page as a whole.
  return { title: t("auth.forgotPassword") };
}

export default Screen;
