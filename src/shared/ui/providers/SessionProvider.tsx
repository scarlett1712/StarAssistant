"use client";

import type { Session } from "next-auth";
import { SessionProvider, useSession } from "next-auth/react";
import { useEffect } from "react";
import { setCacheScope } from "@/shared/client/cacheSync";

/** Clear cached data when the signed-in account changes. Mount before children so this runs before screen effects. */
function CacheScopeGuard() {
  const { data, status } = useSession();
  const userId = data?.user?.id ?? null;
  useEffect(() => {
    if (status !== "loading") setCacheScope(userId);
  }, [status, userId]);
  return null;
}

export function AppSessionProvider({
  children,
  session,
}: {
  children: React.ReactNode;
  session?: Session | null;
}) {
  // Pass session only when authenticated so client-side signIn() on /login is never overridden by a stale null prop,
  // while signed-in pages hydrate immediately on frame 1 without an extra /api/auth/session round-trip waterfall.
  return (
    <SessionProvider session={session ?? undefined} refetchOnWindowFocus={false}>
      <CacheScopeGuard />
      {children}
    </SessionProvider>
  );
}
