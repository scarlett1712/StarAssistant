import { redirect } from "next/navigation";
import { getAuthSession } from "@/shared/infrastructure/auth";
import { ROUTES } from "@/shared/config/routes";
import { isStartRoute } from "@/shared/domain/settings";
import { getUserSettings } from "@/features/settings/application/settingsUseCases";

export default async function Home() {
  const session = await getAuthSession();
  if (!session?.user?.id) redirect(ROUTES.login);

  // Honour the landing page chosen in Settings. Fall back to the dashboard if settings can't be read or the value is unknown.
  let target: string = ROUTES.dashboard;
  try {
    const { defaultStartRoute } = await getUserSettings(session.user.id);
    if (isStartRoute(defaultStartRoute)) target = defaultStartRoute;
  } catch (error) {
    console.error("Failed to read the default start route", error);
  }
  redirect(target);
}
