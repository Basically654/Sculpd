// components/calendar/SwipeableRow.tsx
"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  SWIPE_REVEAL_WIDTH,
  FULL_SWIPE_THRESHOLD_RATIO,
  DragAxis,
  resolveDragAxis,
  clampSwipeOffset,
  resolveSwipeOutcome,
} from "@/lib/calendar/swipe-gesture";

interface SwipeableRowProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onRequestDelete: () => void;
  deleteAriaLabel: string;
  foregroundClassName?: string;
  children: React.ReactNode;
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

export default function SwipeableRow({
  isOpen,
  onOpenChange,
  onRequestDelete,
  deleteAriaLabel,
  foregroundClassName = "bg-stone-50 border border-stone-200/90",
  children,
}: SwipeableRowProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<GestureTracking | null>(null);
  const suppressNextClickRef = useRef<boolean>(false);

  const [dragState, setDragState] = useState<{
    offset: number;
    isFullSwipeReady: boolean;
  } | null>(null);

  // Snap closed cleanly when tapping anywhere outside this revealed row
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
      onRequestDelete();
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

    if (isOpen) {
      e.preventDefault();
      e.stopPropagation();
      onOpenChange(false);
    }
  };

  return (
    <div ref={containerRef} className="relative overflow-hidden rounded-2xl">
      {/* Revealed Delete Action Layer (anchored behind right edge) */}
      <div
        className={`absolute inset-0 flex items-center justify-end pr-3.5 transition-colors duration-150 ${
          isFullSwipeReady ? "bg-rose-100/90" : "bg-rose-50/75"
        }`}
        aria-hidden={!isRevealed}
      >
        <button
          type="button"
          onClick={onRequestDelete}
          tabIndex={isOpen ? 0 : -1}
          aria-label={deleteAriaLabel}
          title="Delete"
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

      {/* Foreground Card */}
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
        className={`relative rounded-2xl ${foregroundClassName} ${
          isDragging
            ? "transition-none select-none"
            : "transition-transform duration-200 ease-out"
        }`}
      >
        {children}
      </div>
    </div>
  );
}
