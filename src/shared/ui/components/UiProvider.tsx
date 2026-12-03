"use client";

import { MotionConfig } from "framer-motion";
import type { ReactNode } from "react";
import { ConfirmProvider } from "./ConfirmDialog";
import { ToastProvider } from "./Toast";

/**
 * Provider for shared toasts and confirmation dialogs, and for motion preferences. Mount once in the root layout.
 *
 * reducedMotion="user" makes every Framer Motion animation honour the operating system's "reduce motion" setting
 * (WCAG 2.3.3). The matching CSS rule in globals.css covers animations that are not driven by JavaScript.
 */
export function UiProvider({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <ConfirmProvider>{children}</ConfirmProvider>
      </ToastProvider>
    </MotionConfig>
  );
}
