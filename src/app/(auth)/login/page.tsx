import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import Screen from "@/features/auth/presentation/LoginScreen";
import { getUserSettings } from "@/features/settings/application/settingsUseCases";
import { ROUTES } from "@/shared/config/routes";
import { isStartRoute } from "@/shared/domain/settings";
import { getAuthSession } from "@/shared/infrastructure/auth";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("login.title") };
}

export default async function LoginPage() {
  const session = await getAuthSession();
  if (session?.user?.id) {
    let target: string = ROUTES.dashboard;
    try {
      const { defaultStartRoute } = await getUserSettings(session.user.id);
      if (isStartRoute(defaultStartRoute)) target = defaultStartRoute;
    } catch {
      // Fall back to dashboard
    }
    redirect(target);
  }
  return <Screen />;
}
