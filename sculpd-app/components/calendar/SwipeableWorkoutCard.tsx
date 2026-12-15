// components/calendar/SwipeableWorkoutCard.tsx
"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { DayWorkoutSummary } from "@/lib/calendar/calendar-service";
import {
  SWIPE_REVEAL_WIDTH,
  FULL_SWIPE_THRESHOLD_RATIO,
  DragAxis,
  resolveDragAxis,
  clampSwipeOffset,
  resolveSwipeOutcome,
} from "@/lib/calendar/swipe-gesture";

interface SwipeableWorkoutCardProps {
  session: DayWorkoutSummary;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onRequestDelete: (session: DayWorkoutSummary) => void;
  onEditDate: (session: DayWorkoutSummary) => void;
}

interface GestureTracking {
  pointerId: number;
  startX: number;
  startY: number;
  startOffset: number;
  axis: DragAxis;
  currentOffset: number;
  width: number;
}

export default function SwipeableWorkoutCard({
  session,
  isOpen,
  onOpenChange,
  onRequestDelete,
  onEditDate,
}: SwipeableWorkoutCardProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<GestureTracking | null>(null);
  const suppressNextClickRef = useRef<boolean>(false);

  const [dragState, setDragState] = useState<{
    offset: number;
    isFullSwipeReady: boolean;
  } | null>(null);

  // Snap closed cleanly when tapping anywhere outside this revealed card
  useEffect(() => {
    if (!isOpen) return;

    const handleOutsidePointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        onOpenChange(false);
      }
    };

    document.addEventListener("pointerdown", handleOutsidePointerDown, true);
    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointerDown, true);
    };
  }, [isOpen, onOpenChange]);

  const translateX =
    dragState !== null ? dragState.offset : isOpen ? -SWIPE_REVEAL_WIDTH : 0;
  const isDragging = dragState !== null;
  const absOffset = Math.abs(translateX);
  const revealProgress = Math.min(1, absOffset / SWIPE_REVEAL_WIDTH);
  const isRevealed = absOffset > 4;
  const isFullSwipeReady = dragState?.isFullSwipeReady ?? false;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;

    const width = containerRef.current?.offsetWidth || 320;
    const startOffset = isOpen ? -SWIPE_REVEAL_WIDTH : 0;

    gestureRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startOffset,
      axis: null,
      currentOffset: startOffset,
      width,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    if (g.axis === "y") return;

    const deltaX = e.clientX - g.startX;
    const deltaY = e.clientY - g.startY;

    if (g.axis === null) {
      const axis = resolveDragAxis(deltaX, deltaY);
      if (axis === null) return;
      g.axis = axis;
      if (axis === "y") return;

      suppressNextClickRef.current = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported or unavailable
      }
    }

    const nextOffset = clampSwipeOffset(g.startOffset + deltaX, g.width);
    g.currentOffset = nextOffset;
    const fullReady =
      g.width > 0 && Math.abs(nextOffset) >= g.width * FULL_SWIPE_THRESHOLD_RATIO;

    setDragState({
      offset: nextOffset,
      isFullSwipeReady: fullReady,
    });
  };

  const finishGesture = (
    e: React.PointerEvent<HTMLDivElement>,
    canceled: boolean
  ) => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;

    gestureRef.current = null;

    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore release errors
      }
    }

    if (g.axis !== "x") {
      setDragState(null);
      return;
    }

    const deltaX = e.clientX - g.startX;
    setDragState(null);

    // Prevent click firing on inner links/buttons immediately after horizontal drag
    window.setTimeout(() => {
      suppressNextClickRef.current = false;
    }, 0);

    if (canceled) {
      onOpenChange(false);
      return;
    }

    const outcome = resolveSwipeOutcome({
      currentOffset: g.currentOffset,
      startOffset: g.startOffset,
      deltaX,
      containerWidth: g.width,
    });

    if (outcome === "delete") {
      onOpenChange(true);
      onRequestDelete(session);
    } else if (outcome === "open") {
      onOpenChange(true);
    } else {
      onOpenChange(false);
    }
  };

  const handleForegroundClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressNextClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    // Tapping a revealed card cleanly snaps it back to resting 0px instead of navigating
    if (isOpen) {
      e.preventDefault();
      e.stopPropagation();
      onOpenChange(false);
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative overflow-hidden rounded-2xl"
    >
      {/* Revealed Delete Action Layer (anchored behind right edge) */}
      <div
        className={`absolute inset-0 flex items-center justify-end pr-3.5 transition-colors duration-150 ${
          isFullSwipeReady ? "bg-rose-100/90" : "bg-rose-50/75"
        }`}
        aria-hidden={!isRevealed}
      >
        <button
          type="button"
          onClick={() => onRequestDelete(session)}
          tabIndex={isOpen ? 0 : -1}
          aria-label={`Delete ${session.routineName} workout`}
          title="Delete workout"
          style={{
            opacity: revealProgress,
            transform: `scale(${
              isFullSwipeReady ? 1.08 : 0.78 + 0.22 * revealProgress
            })`,
          }}
          className={`w-11 h-11 rounded-full bg-rose-600 hover:bg-rose-700 active:scale-95 text-white flex items-center justify-center shadow-sm transition-all duration-150 cursor-pointer ${
            isRevealed ? "pointer-events-auto" : "pointer-events-none"
          } ${isFullSwipeReady ? "ring-4 ring-rose-200" : ""}`}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={2}
            stroke="currentColor"
            className="w-5 h-5"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0"
            />
          </svg>
        </button>
      </div>

      {/* Foreground Workout Card (opaque warm stone surface so background button stays hidden at 0px) */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishGesture(e, false)}
        onPointerCancel={(e) => finishGesture(e, true)}
        onClickCapture={handleForegroundClickCapture}
        onDragStart={(e) => e.preventDefault()}
        style={{
          transform: `translateX(${translateX}px)`,
          touchAction: "pan-y",
        }}
        className={`relative p-3.5 rounded-2xl bg-stone-50 border border-stone-200/90 space-y-2 ${
          isDragging
            ? "transition-none select-none"
            : "transition-transform duration-200 ease-out"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-bold text-zinc-900">
                {session.routineName}
              </h4>
              {session.status === "completed" ? (
                <span className="text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                  Completed
                </span>
              ) : (
                <span className="text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 animate-pulse">
                  In Progress
                </span>
              )}
            </div>
            <p className="text-xs font-mono text-stone-500 mt-0.5">
              {session.formattedTime} • {session.formattedDuration}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {session.prCount > 0 && (
              <span className="text-[10px] font-mono font-bold bg-amber-50 text-amber-900 border border-amber-200 px-1.5 py-0.5 rounded">
                {session.prCount} PR{session.prCount === 1 ? "" : "s"}
              </span>
            )}

            <button
              type="button"
              onClick={() => onEditDate(session)}
              className="text-xs font-mono text-stone-500 hover:text-zinc-900 p-1 rounded-lg hover:bg-stone-200 transition-colors cursor-pointer"
              title="Correct or change session date"
            >
              ✏️ Edit Date
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs font-mono text-stone-600 pt-1 border-t border-stone-200/50">
          <span>
            {session.totalSets} set{session.totalSets === 1 ? "" : "s"} •{" "}
            {session.formattedVolume}
          </span>

          {session.status === "completed" ? (
            <Link
              href={`/history/${session.sessionId}`}
              draggable={false}
              className="text-xs font-bold text-zinc-900 hover:underline inline-flex items-center gap-1"
            >
              <span>View Record</span>
              <span>→</span>
            </Link>
          ) : (
            <Link
              href={`/workout/${session.routineId}`}
              draggable={false}
              className="text-xs font-bold text-amber-900 hover:underline inline-flex items-center gap-1"
            >
              <span>Resume</span>
              <span>→</span>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
