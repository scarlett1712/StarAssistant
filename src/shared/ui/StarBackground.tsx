"use client";

import React from "react";

interface StarBackgroundProps {
  children: React.ReactNode;
  /**
   * Wrap the content in a <main> landmark, so screen reader users can jump straight to it. Leave it off when the
   * content already contains its own <main>, as the signed-in app shell does. A page may have only one.
   */
  landmark?: boolean;
}

export function StarBackground({ children, landmark = false }: StarBackgroundProps) {
  const Content = landmark ? "main" : "div";
  return (
    <div 
      className="relative min-h-[100dvh] h-[100dvh] w-full overflow-hidden pt-[env(safe-area-inset-top)]"
      style={{
        backgroundImage: "url('/bg-stars.png')",
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundAttachment: "fixed"
      }}
    >
      <div className="star-bg-dimmer pointer-events-none fixed inset-0 z-0 transition-colors" />
      {/* Scrollable so tall forms and the on-screen keyboard never clip content inside the fixed-height background. */}
      <Content className="relative z-10 h-full w-full overflow-y-auto overscroll-contain">
        {children}
      </Content>
    </div>
  );
}
