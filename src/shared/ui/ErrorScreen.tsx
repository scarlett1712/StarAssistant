"use client";

import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ASSETS, ROUTES } from "@/shared/config/routes";

interface ErrorScreenProps {
  title: string;
  hint: string;
  /** Reference the user can quote when asking for help. */
  code?: string;
  /** Shown when the failure may be temporary, so trying again can help. */
  onRetry?: () => void;
  /** Extra content under the buttons. */
  children?: ReactNode;
}

/**
 * Full-page message for a failed page, a missing page and similar dead ends, in the app's own look instead of the
 * framework's default. It carries no dependency on the app shell, session or data, so it still renders when those are
 * exactly what broke.
 */
export function ErrorScreen({ title, hint, code, onRetry, children }: ErrorScreenProps) {
  const t = useTranslations("errorPage");
  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface-accent p-5">
      <div className="w-full max-w-[420px] rounded-panel bg-surface p-8 text-center shadow-card">
        <Image src={ASSETS.mascotIcon} alt="" width={96} height={96} className="mx-auto mb-4 h-24 w-24" priority />
        <h1 className="mb-2 text-2xl font-black text-primary-ink">{title}</h1>
        {/* role="alert" so a screen reader announces the failure as soon as the page appears. */}
        <p role="alert" className="mb-6 text-sm leading-relaxed text-fg-muted">
          {hint}
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="rounded-xl bg-primary px-5 py-3 text-sm font-bold text-white shadow-md transition-all hover:bg-primary-hover active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              {t("retry")}
            </button>
          )}
          <Link
            href={ROUTES.home}
            className="rounded-xl bg-surface-raised px-5 py-3 text-sm font-bold text-fg transition-all hover:bg-surface-raised-hover active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            {t("backHome")}
          </Link>
        </div>
        {code && <p className="mt-5 text-xs text-fg-muted">{t("errorCode", { digest: code })}</p>}
        {children}
      </div>
    </main>
  );
}
