// components/workout/PROverlay.tsx
"use client";

import React, { useEffect } from "react";
import { PRResult } from "@/lib/pr/pr-detector";

interface PROverlayProps {
  prData: PRResult | null;
  onDismiss: () => void;
  autoDismissMs?: number;
}

export default function PROverlay({
  prData,
  onDismiss,
  autoDismissMs = 3000,
}: PROverlayProps) {
  useEffect(() => {
    if (!prData || !prData.isPR) return;

    const timer = setTimeout(() => {
      onDismiss();
    }, autoDismissMs);

    return () => clearTimeout(timer);
  }, [prData, onDismiss, autoDismissMs]);

  if (!prData || !prData.isPR || !prData.current) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-label="Personal Record Achievement"
      onClick={onDismiss}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center p-6 bg-zinc-950/95 backdrop-blur-sm cursor-pointer animate-in fade-in duration-200"
    >
      <div className="w-full max-w-sm text-center space-y-6">
        {/* Dignified Accomplishment Badge */}
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-950/40 border border-amber-500/30">
          <span className="text-amber-300 text-xs font-mono font-bold tracking-widest uppercase">
            ★ NEW PR
          </span>
          {prData.badgeText && (
            <span className="text-[11px] font-mono font-bold text-amber-200 bg-amber-900/60 px-2 py-0.5 rounded-full">
              {prData.badgeText}
            </span>
          )}
        </div>

        {/* Exercise Name */}
        <div>
          <h2 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-white leading-tight">
            {prData.exerciseName || "EXERCISE"}
          </h2>
        </div>

        {/* New Milestone Record */}
        <div className="py-4 border-y border-zinc-800/80 space-y-1">
          <div className="text-4xl sm:text-5xl font-mono font-bold text-white tracking-tight">
            {prData.current.displayText ? (
              prData.current.displayText
            ) : (
              <>
                {prData.current.weight}{" "}
                <span className="text-2xl text-stone-400 font-medium">lbs</span>
              </>
            )}{" "}
            ×{" "}
            {typeof prData.current.durationSeconds === "number" &&
            prData.current.durationSeconds > 0
              ? `${prData.current.durationSeconds}s`
              : prData.current.reps}
          </div>
          <p className="text-[11px] font-mono uppercase tracking-widest text-stone-400">
            Personal Record
          </p>
        </div>

        {/* Previous Benchmark Reference */}
        {prData.previous && (
          <div className="font-mono text-sm space-y-1 text-stone-400">
            <span className="text-[11px] uppercase tracking-widest text-stone-500 font-medium block">
              Previous:
            </span>
            <span className="text-stone-300 font-bold">
              {prData.previous.displayText
                ? prData.previous.displayText
                : `${prData.previous.weight} lbs`}{" "}
              ×{" "}
              {typeof prData.previous.durationSeconds === "number" &&
              prData.previous.durationSeconds > 0
                ? `${prData.previous.durationSeconds}s`
                : prData.previous.reps}
            </span>
          </div>
        )}

        <p className="text-[11px] font-mono uppercase tracking-widest text-stone-500 pt-2">
          Tap anywhere to continue
        </p>
      </div>
    </div>
  );
}
