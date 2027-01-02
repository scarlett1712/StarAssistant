"use client";

import Link from "next/link";
import { signIn, useSession } from "next-auth/react";
import { clearCache } from "@/shared/client/cacheSync";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, Suspense } from "react";
import { StarBackground } from "@/shared/ui/StarBackground";
import { WelcomeLoading } from "@/shared/ui/WelcomeLoading";
import { Button, Field, FieldLabel, TextInput } from "@/shared/ui/components";
import { useTranslations } from "next-intl";
import { AuthCard } from "./components/AuthCard";
import { AuthMascotChat } from "./components/AuthMascotChat";
import { AuthNotice } from "./components/AuthNotice";
import { PasswordInput } from "./components/PasswordInput";
import { ROUTES } from "@/shared/config/routes";
import { LOGIN_RATE_LIMITED_ERROR } from "@/shared/config/auth";

/**
 * Notices driven by the query string ("?registered=1", "?revoked=1"). Reading the query string forces everything that
 * contains it out of the server-rendered HTML, so it lives in this small component, inside its own Suspense boundary.
 * The sign-in form around it then renders on the server: a visitor, a search engine or a screen reader gets the page
 * at once instead of an empty "Loading" until scripts run.
 */
function QueryNotices() {
  const t = useTranslations("auth");
  const searchParams = useSearchParams();
  return (
    <>
      {searchParams.get("registered") === "1" && <AuthNotice tone="success">{t("login.justRegistered")}</AuthNotice>}
      {searchParams.get("revoked") === "1" && <AuthNotice tone="warning">{t("login.sessionRevoked")}</AuthNotice>}
    </>
  );
}

function LoginContent() {
  const t = useTranslations("auth");
  const tc = useTranslations("common");
  const { data, status } = useSession();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showLoading, setShowLoading] = useState(false);
  const isSigningInRef = useRef(false);

  useEffect(() => {
    // Only auto-redirect if already authenticated on arrival; do not race with handleSubmit's welcome transition.
    if (!isSigningInRef.current && status === "authenticated" && data?.user?.id) {
      router.replace(ROUTES.home);
    }
  }, [data?.user?.id, router, status]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    isSigningInRef.current = true;
    try {
      const res = await signIn("credentials", { email: email.trim(), password, redirect: false });
      if (res?.error) {
        isSigningInRef.current = false;
        setError(res.error === LOGIN_RATE_LIMITED_ERROR ? t("login.tooManyAttempts") : t("login.invalidCredentials"));
        return;
      }

      clearCache(); // Clear old cached data from previous session
      setShowLoading(true);
      setTimeout(() => {
        window.location.replace(ROUTES.home);
      }, 1000);
    } catch {
      isSigningInRef.current = false;
    } finally {
      setLoading(false);
    }
  }

  return (
    <StarBackground landmark>
      <AuthCard title={t("login.title")} subtitle={t("login.subtitle")}>
        <Suspense fallback={null}>
          <QueryNotices />
        </Suspense>
        {error && <AuthNotice tone="error">{error}</AuthNotice>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Field label={t("field.email")}>
            <TextInput
              type="email" autoComplete="email" required
              value={email} onChange={(e) => setEmail(e.target.value)}
              placeholder={t("login.emailPlaceholder")}
            />
          </Field>
          <div>
            <div className="flex items-center justify-between">
              <FieldLabel htmlFor="password">{t("field.password")}</FieldLabel>
              <Link href={ROUTES.forgotPassword} className="mb-1.5 text-xs font-semibold text-primary hover:underline">
                {tc("auth.forgotPassword")}
              </Link>
            </div>
            <PasswordInput
              id="password" autoComplete="current-password" required
              value={password} onChange={(e) => setPassword(e.target.value)}
              placeholder={t("field.passwordPlaceholder")}
              visible={showPassword} onToggleVisible={() => setShowPassword((v) => !v)}
            />
          </div>
          <Button type="submit" size="lg" fullWidth loading={loading} loadingText={t("login.submitting")}>
            {t("login.submit")}
          </Button>
        </form>

        <p className="mt-5 text-center text-sm text-ink-muted">
          {t("login.noAccount")}{" "}
          <Link href={ROUTES.register} className="font-semibold text-primary hover:underline">{t("login.registerLink")}</Link>
        </p>
      </AuthCard>

      <AuthMascotChat greeting={t("chat.loginGreeting")} placeholder={t("chat.loginPlaceholder")} />

      {showLoading && <WelcomeLoading />}
    </StarBackground>
  );
}

export default function LoginScreen() {
  return <LoginContent />;
}
