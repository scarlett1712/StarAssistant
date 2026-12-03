import { getTranslations } from "next-intl/server";
import { Spinner } from "@/shared/ui/components/Spinner";

/**
 * Shown while a page is being prepared on the server, so a slow navigation shows progress instead of a frozen screen.
 * role="status" lets a screen reader announce it.
 */
export default async function Loading() {
  const t = await getTranslations("errorPage");
  return (
    <div className="flex min-h-dvh items-center justify-center bg-primary-soft">
      <Spinner className="h-10 w-10 text-primary" label={t("loading")} />
    </div>
  );
}
