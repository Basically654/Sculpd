// components/workout/TimedExerciseTimer.tsx
"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  PREP_COUNTDOWN_SECONDS,
  TimedTimerSnapshot,
  createInitialTimedTimer,
  setTimedTimerTargetSeconds,
  startTimedTimer,
  tickTimedTimer,
  pauseTimedTimer,
  resumeTimedTimer,
  resetTimedTimer,
  getCompletedDurationForEarlyFinish,
} from "@/lib/workout/timed-exercise-timer";
import {
  playCountdownCue,
  playRestCompleteChime,
} from "@/lib/notifications/rest-notifier";

interface TimedExerciseTimerProps {
  headline: string;
  isBodyweight: boolean;
  initialWeight: string;
  initialDurationSeconds: number;
  isSubmitting: boolean;
  validationError: string | null;
  onLogTimedSet: (weight: number, durationSeconds: number) => Promise<void>;
}

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export default function TimedExerciseTimer({
  headline,
  isBodyweight,
  initialWeight,
  initialDurationSeconds,
  isSubmitting,
  validationError,
  onLogTimedSet,
}: TimedExerciseTimerProps) {
  const safeInitialDur = Math.max(1, Math.round(initialDurationSeconds || 30));

  const [weight, setWeight] = useState<string>(initialWeight);
  const [durationInput, setDurationInput] = useState<string>(
    String(safeInitialDur)
  );
  const [localError, setLocalError] = useState<string | null>(null);
  const [timerState, setTimerState] = useState<TimedTimerSnapshot>(() =>
    createInitialTimedTimer(safeInitialDur)
  );

  const isCompletingRef = useRef<boolean>(false);
  const weightRef = useRef<string>(weight);
  const onLogTimedSetRef = useRef(onLogTimedSet);

  useEffect(() => {
    weightRef.current = weight;
  }, [weight]);

  useEffect(() => {
    onLogTimedSetRef.current = onLogTimedSet;
  }, [onLogTimedSet]);

  const parseTargetDuration = (): number | null => {
    const parsed = parseInt(durationInput, 10);
    if (isNaN(parsed) || parsed < 1) {
      setLocalError("Enter hold duration ≥ 1 second");
      return null;
    }
    return parsed;
  };

  const parseWeight = (): number | null => {
    const raw = weightRef.current.trim();
    if (raw === "") return 0;
    const parsed = parseFloat(raw);
    if (isNaN(parsed) || parsed < 0) {
      setLocalError(
        isBodyweight ? "Enter added weight ≥ 0" : "Enter weight ≥ 0"
      );
      return null;
    }
    return parsed;
  };

  const submitDuration = async (completedSeconds: number) => {
    if (isCompletingRef.current) return;
    const parsedWeight = parseWeight();
    if (parsedWeight === null) return;

    isCompletingRef.current = true;
    setLocalError(null);
    try {
      await onLogTimedSetRef.current(
        parsedWeight,
        Math.max(1, Math.round(completedSeconds))
      );
    } catch (err: any) {
      setLocalError(err?.message || "Failed to log timed set.");
      isCompletingRef.current = false;
    }
  };

  // Drift-free Date.now() interval loop during active prep or work
  useEffect(() => {
    if (timerState.phase !== "prep" && timerState.phase !== "work") return;

    const intervalId = window.setInterval(() => {
      setTimerState((prev) => {
        const { next, event } = tickTimedTimer(prev, Date.now());
        if (event === "prep_tick") {
          playCountdownCue("tick");
        } else if (event === "work_started") {
          playCountdownCue("go");
        } else if (event === "work_completed") {
          playRestCompleteChime();
          void submitDuration(prev.targetSeconds);
        }
        return next;
      });
    }, 100);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [timerState.phase]);

  const handleStartTimer = () => {
    setLocalError(null);
    const parsedDur = parseTargetDuration();
    if (parsedDur === null) return;
    if (parseWeight() === null) return;

    isCompletingRef.current = false;
    playCountdownCue("tick");
    setTimerState((prev) =>
      startTimedTimer(setTimedTimerTargetSeconds(prev, parsedDur), Date.now())
    );
  };

  const handlePauseOrResume = () => {
    setTimerState((prev) =>
      prev.phase === "paused"
        ? resumeTimedTimer(prev, Date.now())
        : pauseTimedTimer(prev, Date.now())
    );
  };

  const handleReset = () => {
    isCompletingRef.current = false;
    setLocalError(null);
    setTimerState((prev) => resetTimedTimer(prev));
  };

  const handleFinishOrLogManual = () => {
    if (timerState.phase === "idle") {
      const parsedDur = parseTargetDuration();
      if (parsedDur === null) return;
      void submitDuration(parsedDur);
      return;
    }

    const completed = getCompletedDurationForEarlyFinish(
      timerState,
      Date.now()
    );
    setTimerState((prev) => resetTimedTimer(prev));
    void submitDuration(completed);
  };

  const handleDurationChange = (nextRaw: string) => {
    setDurationInput(nextRaw);
    setLocalError(null);
    const parsed = parseInt(nextRaw, 10);
    if (!isNaN(parsed) && parsed >= 1) {
      setTimerState((prev) => setTimedTimerTargetSeconds(prev, parsed));
    }
  };

  const adjustDuration = (delta: number) => {
    const current = parseInt(durationInput, 10) || safeInitialDur;
    const next = Math.max(1, current + delta);
    handleDurationChange(String(next));
  };

  const activeError = localError || validationError;
  const isRunningOrPaused = timerState.phase !== "idle";
  const effectivePhase =
    timerState.phase === "paused"
      ? timerState.pausedFromPhase || "work"
      : timerState.phase;

  const progressPercent =
    effectivePhase === "prep"
      ? Math.min(
          100,
          Math.max(
            0,
            ((PREP_COUNTDOWN_SECONDS - timerState.prepRemaining) /
              PREP_COUNTDOWN_SECONDS) *
              100
          )
        )
      : effectivePhase === "work" && timerState.targetSeconds > 0
      ? Math.min(
          100,
          Math.max(
            0,
            ((timerState.targetSeconds - timerState.workRemaining) /
              timerState.targetSeconds) *
              100
          )
        )
      : 0;

  return (
    <div className="pt-2.5 space-y-2.5">
      {activeError && (
        <p className="text-xs font-mono text-rose-600 font-medium">
          {activeError}
        </p>
      )}

      {/* Context Header */}
      <div className="flex items-baseline justify-between gap-1 font-mono">
        <span className="text-xs font-bold uppercase tracking-wider text-zinc-900 shrink-0">
          {headline}
        </span>
        <span className="text-[10px] text-stone-400 tracking-tight text-right truncate">
          Timed Set • 3s prep countdown
        </span>
      </div>

      {!isRunningOrPaused ? (
        /* Pre-Start State */
        <div className="space-y-2.5">
          <div className="flex items-end gap-2">
            {/* Optional Weight / Added Load Input */}
            <div className="flex-1 min-w-0">
              <label
                htmlFor="timed-weight-input"
                className="block text-[10px] font-mono uppercase tracking-widest text-stone-500 font-semibold mb-1 pl-0.5"
              >
                {isBodyweight ? "Added Weight (lbs)" : "Weight (optional)"}
              </label>
              <div className="relative">
                <input
                  id="timed-weight-input"
                  type="number"
                  step="any"
                  min="0"
                  inputMode="decimal"
                  placeholder="0"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  className="w-full h-14 bg-white border-2 border-stone-300 hover:border-stone-400 focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 rounded-xl pr-10 pl-3 font-mono font-bold text-2xl text-center text-zinc-950 placeholder:text-stone-300 placeholder:text-xl placeholder:font-normal transition-colors shadow-xs"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-stone-400 pointer-events-none font-medium select-none">
                  {isBodyweight ? "+lbs" : "lbs"}
                </span>
              </div>
            </div>

            {/* Target Duration Input (Whole Seconds, No Minimum Floor) */}
            <div className="w-32 shrink-0">
              <label
                htmlFor="timed-duration-input"
                className="block text-[10px] font-mono uppercase tracking-widest text-stone-500 font-semibold mb-1 pl-0.5"
              >
                Duration (sec)
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => adjustDuration(-5)}
                  className="h-14 w-8 rounded-xl bg-stone-100 hover:bg-stone-200 border border-stone-200 text-zinc-700 font-mono font-bold text-xs active:scale-95 transition-all cursor-pointer shrink-0"
                  aria-label="Decrease duration by 5 seconds"
                >
                  -5
                </button>
                <div className="relative flex-1 min-w-0">
                  <input
                    id="timed-duration-input"
                    type="number"
                    min="1"
                    step="1"
                    inputMode="numeric"
                    placeholder="30"
                    value={durationInput}
                    onChange={(e) => handleDurationChange(e.target.value)}
                    className="w-full h-14 bg-white border-2 border-stone-300 hover:border-stone-400 focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 rounded-xl pr-5 pl-1 font-mono font-bold text-2xl text-center text-zinc-950 placeholder:text-stone-300 transition-colors shadow-xs"
                  />
                  <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-stone-400 pointer-events-none font-medium select-none">
                    s
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => adjustDuration(5)}
                  className="h-14 w-8 rounded-xl bg-stone-100 hover:bg-stone-200 border border-stone-200 text-zinc-700 font-mono font-bold text-xs active:scale-95 transition-all cursor-pointer shrink-0"
                  aria-label="Increase duration by 5 seconds"
                >
                  +5
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleStartTimer}
              disabled={isSubmitting}
              className="flex-1 h-14 rounded-xl bg-zinc-900 hover:bg-zinc-800 active:scale-[0.98] text-white font-mono font-bold text-xs uppercase tracking-wider shadow-xs transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
            >
              <span>▶ Start Timer ({timerState.targetSeconds}s)</span>
            </button>

            <button
              type="button"
              onClick={handleFinishOrLogManual}
              disabled={isSubmitting}
              className="h-14 px-3.5 rounded-xl bg-white hover:bg-stone-100 border border-stone-300 active:scale-95 text-zinc-800 font-mono font-bold text-[11px] uppercase tracking-wider shadow-xs transition-all cursor-pointer disabled:opacity-50 shrink-0"
              title="Log target duration directly without running timer"
            >
              Log Set
            </button>
          </div>
        </div>
      ) : (
        /* Active Prep (3 -> 2 -> 1) or Active Work Timer */
        <div
          className={`p-4 rounded-2xl border space-y-4 transition-colors ${
            timerState.phase === "prep"
              ? "bg-amber-50/70 border-amber-300"
              : timerState.phase === "paused"
              ? "bg-stone-100 border-stone-300"
              : "bg-zinc-950 border-zinc-800 text-white"
          }`}
        >
          <div className="flex items-center justify-between font-mono">
            <span
              className={`text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-full border ${
                timerState.phase === "prep"
                  ? "bg-amber-100 text-amber-900 border-amber-300"
                  : timerState.phase === "paused"
                  ? "bg-stone-200 text-zinc-800 border-stone-300"
                  : "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
              }`}
            >
              {timerState.phase === "prep"
                ? "Get Ready • Position"
                : timerState.phase === "paused"
                ? `Paused (${
                    timerState.pausedFromPhase === "prep" ? "Prep" : "Work"
                  })`
                : "Hold / Active Work"}
            </span>

            <span
              className={`text-[11px] ${
                timerState.phase === "work" ? "text-stone-400" : "text-stone-500"
              }`}
            >
              Target: {timerState.targetSeconds}s
            </span>
          </div>

          {/* Primary Countdown Display */}
          <div className="text-center py-1 space-y-2">
            <div
              className={`text-6xl font-mono font-black tracking-tight tabular-nums ${
                timerState.phase === "prep"
                  ? "text-amber-950"
                  : timerState.phase === "paused"
                  ? "text-zinc-900"
                  : "text-white"
              }`}
            >
              {effectivePhase === "prep"
                ? timerState.prepRemaining
                : formatClock(timerState.workRemaining)}
            </div>

            {effectivePhase === "prep" && (
              <p className="text-xs font-mono text-amber-900 font-semibold">
                Starting {timerState.targetSeconds}s hold in{" "}
                {timerState.prepRemaining}...
              </p>
            )}

            {/* Progress Track */}
            <div
              className={`w-full h-1.5 rounded-full overflow-hidden ${
                timerState.phase === "work" ? "bg-zinc-800" : "bg-stone-200"
              }`}
            >
              <div
                style={{ width: `${progressPercent}%` }}
                className={`h-full transition-all duration-100 ${
                  effectivePhase === "prep" ? "bg-amber-500" : "bg-emerald-500"
                }`}
              />
            </div>
          </div>

          {/* Timer Controls: Pause/Resume, Reset, Finish Early / Log Set */}
          <div className="grid grid-cols-3 gap-2 font-mono">
            <button
              type="button"
              onClick={handlePauseOrResume}
              className={`h-11 rounded-xl font-bold text-xs uppercase tracking-wider active:scale-95 transition-all cursor-pointer ${
                timerState.phase === "work"
                  ? "bg-zinc-800 hover:bg-zinc-700 text-white border border-zinc-700"
                  : "bg-white hover:bg-stone-50 text-zinc-900 border border-stone-300"
              }`}
            >
              {timerState.phase === "paused" ? "Resume" : "Pause"}
            </button>

            <button
              type="button"
              onClick={handleReset}
              className={`h-11 rounded-xl font-bold text-xs uppercase tracking-wider active:scale-95 transition-all cursor-pointer ${
                timerState.phase === "work"
                  ? "bg-zinc-900 hover:bg-zinc-800 text-stone-300 border border-zinc-700"
                  : "bg-white hover:bg-stone-50 text-stone-600 border border-stone-300"
              }`}
            >
              Reset
            </button>

            <button
              type="button"
              onClick={handleFinishOrLogManual}
              disabled={isSubmitting}
              className="h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-zinc-950 font-black text-xs uppercase tracking-wider transition-all cursor-pointer disabled:opacity-50"
            >
              {effectivePhase === "work" ? "Finish & Log" : "Log Set"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
