import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ErrorScreen } from "@/shared/ui/ErrorScreen";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("errorPage");
  return { title: t("notFoundTitle") };
}

/** A URL that matches no page. The same look as other failures, with only a way home because retrying cannot help. */
export default async function NotFound() {
  const t = await getTranslations("errorPage");
  return <ErrorScreen title={t("notFoundTitle")} hint={t("notFoundHint")} />;
}
