// components/calendar/SwipeableWorkoutCard.tsx
"use client";

import React from "react";
import Link from "next/link";
import { DayWorkoutSummary } from "@/lib/calendar/calendar-service";
import SwipeableRow from "./SwipeableRow";

interface SwipeableWorkoutCardProps {
  session: DayWorkoutSummary;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onRequestDelete: (session: DayWorkoutSummary) => void;
  onEditDate: (session: DayWorkoutSummary) => void;
}

export default function SwipeableWorkoutCard({
  session,
  isOpen,
  onOpenChange,
  onRequestDelete,
  onEditDate,
}: SwipeableWorkoutCardProps) {
  return (
    <SwipeableRow
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      onRequestDelete={() => onRequestDelete(session)}
      deleteAriaLabel={`Delete ${session.routineName} workout`}
      foregroundClassName="p-3.5 bg-stone-50 border border-stone-200/90 space-y-2"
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
    </SwipeableRow>
  );
}
