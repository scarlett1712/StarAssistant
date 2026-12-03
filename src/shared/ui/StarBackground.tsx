"use client";

import React from "react";

export function StarBackground({ children }: { children: React.ReactNode }) {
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
      <div className="relative z-10 h-full w-full overflow-y-auto overscroll-contain">
        {children}
      </div>
    </div>
  );
}
