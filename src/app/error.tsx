"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { ErrorScreen } from "@/shared/ui/ErrorScreen";

/**
 * Shown when a page throws while rendering, for example when the database is down during a server render. Without
 * this the visitor sees the framework's bare error page. `reset` asks Next.js to render the page again.
 */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations("errorPage");

  useEffect(() => {
    // The digest links this to the server log, where the real cause is. The message itself is not shown to the user.
    console.error("Page error:", error);
  }, [error]);

  return <ErrorScreen title={t("somethingWentWrong")} hint={t("somethingWentWrongHint")} code={error.digest} onRetry={reset} />;
}
