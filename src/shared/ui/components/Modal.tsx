"use client";

import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { IconButton } from "./Button";
import { cn } from "./cn";
import { focusableWithin, nextFocusIndex, shouldCloseOnBackdropClick } from "./focusTrap";
import { lockBackgroundScroll, unlockBackgroundScroll } from "./scrollLock";

export type ModalSize = "sm" | "md" | "lg";

const sizeClasses: Record<ModalSize, string> = {
  sm: "max-w-[360px]",
  md: "max-w-[420px]",
  lg: "max-w-[500px]",
};

/** Modal stacking level above the draggable mascot (250) and below toasts (320). */
export const MODAL_Z_CLASS = "z-[260]";

// Only the topmost modal handles Escape and Tab so a single keypress acts on one dialog.
const openStack: string[] = [];

const stopPropagation = (event: { stopPropagation: () => void }) => event.stopPropagation();

const subscribeNoop = () => () => undefined;
/** True after hydration, when document is available for createPortal. */
const useIsClient = () => useSyncExternalStore(subscribeNoop, () => true, () => false);

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  /** Header title. Supply ariaLabel if the title is omitted. */
  title?: ReactNode;
  ariaLabel?: string;
  /** Maximum widths: sm 360px, md 420px, lg 500px. */
  size?: ModalSize;
  children: ReactNode;
  /** Footer area for action buttons. */
  footer?: ReactNode;
  /** Close on backdrop click by default. Disable this for long forms to prevent accidental dismissal. */
  closeOnBackdrop?: boolean;
  hideCloseButton?: boolean;
  /** Extra classes for the modal panel, for example to adjust padding. */
  className?: string;
}

/**
 * Standard modal with a dimmed backdrop, rounded white panel, title, close button and entry and exit animations.
 * Render into document.body through a portal so newer modals stack above earlier ones.
 *
 * Keyboard behaviour (WCAG 2.4.3 and 2.1.2):
 * - Focus moves into the dialog when it opens, to the first control, or to the dialog itself when it has none.
 * - Tab and Shift+Tab stay inside the dialog instead of walking into the page behind it.
 * - Escape closes it (only the topmost dialog).
 * - Focus returns to the control that opened it when it closes.
 */
export function Modal({
  open,
  onClose,
  title,
  ariaLabel,
  size = "md",
  children,
  footer,
  closeOnBackdrop = true,
  hideCloseButton = false,
  className,
}: ModalProps) {
  const tc = useTranslations("common");
  const id = useId();
  const titleId = `${id}-title`;
  const isClient = useIsClient();
  const onCloseRef = useRef(onClose);
  const panelRef = useRef<HTMLDivElement>(null);
  /** Whether the current mouse press began on the backdrop rather than inside the dialog. */
  const pressStartedOnBackdrop = useRef(false);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    openStack.push(id);
    // Remember what had focus so it can be given back. Usually the button that opened the dialog.
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const onKeyDown = (event: KeyboardEvent) => {
      // Another modal is on top of this one: it handles the key.
      if (openStack.at(-1) !== id) return;

      if (event.key === "Escape") {
        onCloseRef.current();
        return;
      }

      if (event.key !== "Tab") return;
      const panel = panelRef.current;
      if (!panel) return;
      const stops = focusableWithin(panel);
      const current = stops.indexOf(document.activeElement as HTMLElement);
      const target = nextFocusIndex(current, stops.length, event.shiftKey);
      if (target === null) return; // Moving between two controls inside the dialog: let the browser do it.
      event.preventDefault();
      (target === -1 ? panel : stops[target]).focus();
    };
    document.addEventListener("keydown", onKeyDown);
    lockBackgroundScroll();

    // Move focus in after the panel has rendered. Prefer a form field over the close button so the user can type
    // straight away, but never steal focus from an element the dialog already focused itself (autoFocus).
    const focusFrame = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel || panel.contains(document.activeElement)) return;
      const stops = focusableWithin(panel);
      const field = stops.find((element) => /^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName));
      (field ?? stops[0] ?? panel).focus();
    });

    return () => {
      cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", onKeyDown);
      openStack.splice(openStack.lastIndexOf(id), 1);
      unlockBackgroundScroll();
      // Give focus back, unless the opener left the page (for example the dialog deleted the thing that opened it).
      if (opener?.isConnected) opener.focus();
    };
  }, [open, id]);

  if (!isClient) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className={cn(
            "fixed inset-0 flex items-center justify-center overflow-y-auto overscroll-contain bg-black/40 p-3 backdrop-blur-sm sm:p-4",
            MODAL_Z_CLASS,
          )}
          onMouseDown={(event) => {
            stopPropagation(event);
            // Only a press that starts on the backdrop itself can end in a close. A press inside the panel bubbles up
            // here too, and its target is the panel or something in it.
            pressStartedOnBackdrop.current = event.target === event.currentTarget;
          }}
          onClick={(event) => {
            event.stopPropagation();
            // Selecting text in a field and releasing outside the panel fires a click on the backdrop. Without this
            // check that closes the dialog and discards what was typed.
            if (event.target === event.currentTarget && shouldCloseOnBackdropClick(pressStartedOnBackdrop.current, closeOnBackdrop)) {
              onClose();
            }
            pressStartedOnBackdrop.current = false;
          }}
          // Portal events bubble to React ancestors such as clickable cards and drop targets.
          // Stop propagation here to prevent actions inside the modal from activating the underlying screen.
          onPointerDown={stopPropagation}
          onContextMenu={stopPropagation}
          onDragOver={stopPropagation}
          onDrop={stopPropagation}
        >
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            aria-label={title ? undefined : ariaLabel}
            // Focusable so focus can rest on the dialog itself when it has no controls. Not part of the Tab order.
            tabIndex={-1}
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            onClick={stopPropagation}
            className={cn(
              "my-auto max-h-[90dvh] w-full overflow-y-auto rounded-panel border border-edge bg-surface p-6 shadow-2xl outline-none sm:p-8",
              sizeClasses[size],
              className,
            )}
          >
            {(title || !hideCloseButton) && (
              <div className="mb-5 flex items-center justify-between gap-3">
                {title ? (
                  <h3 id={titleId} className="text-lg font-black text-primary-ink">
                    {title}
                  </h3>
                ) : (
                  <span />
                )}
                {!hideCloseButton && (
                  <IconButton label={tc("action.close")} onClick={onClose}>
                    <X className="h-5 w-5" />
                  </IconButton>
                )}
              </div>
            )}
            {children}
            {footer && <div className="mt-6 flex gap-2">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
