import { getTranslations } from "next-intl/server";
import { Spinner } from "@/shared/ui/components/Spinner";

/**
 * Scoped to protected (app) routes so the AppShell frame (background, sidebar, header) stays visible during navigation,
 * and root "/" can perform a direct HTTP 307 redirect without streaming a full-screen white loading flash first.
 */
export default async function AppLoading() {
  const t = await getTranslations("errorPage");
  return (
    <div className="flex h-64 items-center justify-center">
      <Spinner className="h-9 w-9 text-primary" label={t("loading")} />
    </div>
  );
}
