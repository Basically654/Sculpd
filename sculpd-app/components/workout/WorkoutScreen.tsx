// components/workout/WorkoutScreen.tsx
"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useUser } from "@/components/auth/UserContext";
import WhoIsTrainingView from "@/components/auth/WhoIsTrainingView";
import { useTimer } from "@/components/timer/TimerContext";
import { useWorkoutSession } from "./hooks/useWorkoutSession";
import DominantRestView from "./DominantRestView";
import PROverlay from "./PROverlay";
import PostWorkoutView from "./PostWorkoutView";
import WorkoutPreview from "./WorkoutPreview";
import TimedExerciseTimer from "./TimedExerciseTimer";
import {
  requestNotificationPermission,
  ensurePushSubscription,
} from "@/lib/notifications/rest-notifier";
import {
  isBodyweightExercise,
  isTimedExercise,
  formatSetSummary,
  getSetProgressLabel,
  getSetProgressHeadline,
  isTargetReached,
} from "@/lib/load/load-utils";

interface WorkoutScreenProps {
  routineSlug: string;
}

export default function WorkoutScreen({ routineSlug }: WorkoutScreenProps) {
  const router = useRouter();
  const { activeUserId, activeUser, sessionToken, isLoading: isUserLoading } = useUser();
  const timer = useTimer();

  // Local state
  const [weight, setWeight] = useState<string>("");
  const [reps, setReps] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isCompletedSession, setIsCompletedSession] = useState<boolean>(false);
  const [hasStartedWorkout, setHasStartedWorkout] = useState<boolean>(false);
  const [isRestMinimized, setIsRestMinimized] = useState<boolean>(false);

  // If timer stops or finishes, restore default state
  React.useEffect(() => {
    if (!timer.isActive) {
      setIsRestMinimized(false);
    }
  }, [timer.isActive]);

  const {
    routine,
    exercises,
    session,
    sessionSets,
    currentExerciseIndex,
    currentExercise,
    currentExerciseSets,
    previousSet,
    previousSessionSets,
    activePR,
    prsHit,
    isLoading,
    error,
    isFirstExercise,
    isLastExercise,
    goToExercise,
    goToNextExercise,
    goToPreviousExercise,
    logSet,
    deleteLastSet,
    finishWorkout,
    dismissPR,
  } = useWorkoutSession({
    routineSlug,
    userId: activeUserId,
    sessionToken,
    userBodyweight: activeUser?.bodyweight ?? null,
  });

  const isBodyweight = isBodyweightExercise(currentExercise);
  const isTimed = isTimedExercise(currentExercise);
  const targetDurationSeconds =
    currentExercise?.targetDurationSeconds ?? 30;

  // Pre-fill inputs with either the last logged set today or the previous session set
  React.useEffect(() => {
    if (currentExerciseSets.length > 0) {
      const last = currentExerciseSets[currentExerciseSets.length - 1];
      const w = typeof last.addedWeight === "number" ? last.addedWeight : last.weight;
      setWeight(String(w));
      setReps(String(last.reps));
    } else if (previousSet) {
      const w = typeof previousSet.addedWeight === "number" ? previousSet.addedWeight : previousSet.weight;
      setWeight(String(w));
      setReps(String(previousSet.reps));
    } else {
      setWeight(isBodyweight ? "0" : "");
      setReps("");
    }
    setValidationError(null);
  }, [currentExercise?.id, currentExerciseSets.length, previousSet?.id, isBodyweight]);

  // If session is already completed, transition to post-workout summary
  React.useEffect(() => {
    if (session?.status === "completed") {
      setIsCompletedSession(true);
    }
  }, [session?.status]);

  // Auth gate
  if (isUserLoading) {
    return (
      <div className="min-h-screen bg-[#fafaf8] text-zinc-900 flex flex-col items-center justify-center p-4">
        <div className="w-8 h-8 rounded-full border-2 border-zinc-800 border-t-transparent animate-spin mb-4" />
      </div>
    );
  }

  if (!activeUserId) {
    return <WhoIsTrainingView />;
  }

  // Database loading
  if (isLoading) {
    return (
      <main className="min-h-screen bg-[#fafaf8] text-zinc-900 flex flex-col items-center justify-center p-4">
        <div className="w-8 h-8 rounded-full border-2 border-zinc-800 border-t-transparent animate-spin mb-3" />
      </main>
    );
  }

  // Workout Preview before starting (or when routine is loaded without active sets)
  const hasLoggedSets = sessionSets && sessionSets.length > 0;
  if (routine && !hasStartedWorkout && !hasLoggedSets) {
    return (
      <WorkoutPreview
        routineId={routine.id}
        onStart={() => setHasStartedWorkout(true)}
      />
    );
  }

  // Error handling
  if (error || !routine || !currentExercise || !session) {
    return (
      <main className="min-h-screen bg-[#fafaf8] text-zinc-900 p-6 max-w-md mx-auto w-full overflow-x-hidden flex flex-col items-center justify-center text-center space-y-4 font-mono">
        <p className="text-rose-600 text-xs">{error || "Could not load workout."}</p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href={`/workout/edit/${routine?.id || routineSlug}`}
            className="px-4 py-2 rounded-xl bg-zinc-900 text-white text-xs uppercase shadow-xs active:scale-95 transition-transform"
          >
            Edit Routine
          </Link>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-xl bg-white border border-stone-300 text-xs uppercase text-zinc-800 shadow-xs active:scale-95 transition-transform"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={() => router.push("/")}
            className="px-4 py-2 rounded-xl bg-white border border-stone-300 text-xs uppercase text-zinc-800 shadow-xs active:scale-95 transition-transform"
          >
            Dashboard
          </button>
        </div>
      </main>
    );
  }

  // Post-Workout Experience Transition
  if (isCompletedSession) {
    return (
      <PostWorkoutView
        routine={routine}
        session={session}
        sets={sessionSets || []}
        exercises={exercises}
        prsHit={prsHit}
        onSaveNotes={async (notes) => {
          await finishWorkout(notes);
        }}
      />
    );
  }

  const lastLoggedSet =
    currentExerciseSets.length > 0
      ? currentExerciseSets[currentExerciseSets.length - 1]
      : undefined;

  const targetSetsCount =
    typeof currentExercise.targetSets === "number" && currentExercise.targetSets > 0
      ? currentExercise.targetSets
      : null;

  const currentSetNumber = currentExerciseSets.length + 1;
  const isTargetMet = isTargetReached(currentExerciseSets.length, targetSetsCount);
  const currentSetProgressText = getSetProgressLabel(currentSetNumber, targetSetsCount);
  const currentSetHeadline = getSetProgressHeadline(currentSetNumber, targetSetsCount);

  // Handle Set Logging
  const handleLogSet = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setValidationError(null);

    const parsedWeight = parseFloat(weight);
    const parsedReps = parseInt(reps, 10);

    if (isNaN(parsedWeight) || (isBodyweight ? parsedWeight < 0 : parsedWeight <= 0)) {
      setValidationError(isBodyweight ? "Enter added weight ≥ 0" : "Enter weight > 0");
      return;
    }

    if (isNaN(parsedReps) || parsedReps <= 0) {
      setValidationError("Enter reps ≥ 1");
      return;
    }

    // Direct user gesture: Request notification permission on first log set if default
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      requestNotificationPermission()
        .then((perm) => {
          if (perm === "granted" && sessionToken) {
            ensurePushSubscription(sessionToken).catch(() => {});
          }
        })
        .catch(() => {});
    }

    try {
      setIsSubmitting(true);
      await logSet(parsedWeight, parsedReps);
    } catch (err: any) {
      setValidationError(err?.message || "Failed to log set.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogTimedSet = async (
    parsedWeight: number,
    durationSeconds: number
  ) => {
    setValidationError(null);

    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      requestNotificationPermission()
        .then((perm) => {
          if (perm === "granted" && sessionToken) {
            ensurePushSubscription(sessionToken).catch(() => {});
          }
        })
        .catch(() => {});
    }

    try {
      setIsSubmitting(true);
      await logSet(parsedWeight, 0, null, durationSeconds);
    } catch (err: any) {
      setValidationError(err?.message || "Failed to log timed set.");
      throw err;
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFinishWorkout = async () => {
    try {
      timer.stop();
      await finishWorkout();
      setIsCompletedSession(true);
    } catch (err) {
      console.error("Failed to finish workout:", err);
      // Ensure we transition to the post-workout view even if background tasks warn
      setIsCompletedSession(true);
    }
  };

  const isFinalSet =
    targetSetsCount !== null && currentExerciseSets.length >= targetSetsCount;
  const nextExercise =
    currentExerciseIndex + 1 < exercises.length
      ? exercises[currentExerciseIndex + 1]
      : null;

  // DOMINANT REST STATE
  // Sculp'd disappears and timer becomes dominant while resting, unless minimized in Dev Mode to scroll workout
  if (timer.isActive && !isRestMinimized) {
    return (
      <main className="h-full w-full overflow-y-auto overflow-x-hidden bg-[#fafaf8] text-zinc-900 p-4 max-w-md mx-auto font-sans flex flex-col justify-between select-none">
        <DominantRestView
          exercise={currentExercise}
          lastLoggedSet={lastLoggedSet}
          nextSetNumber={currentSetNumber}
          totalSetsTarget={targetSetsCount || 0}
          isFinalSet={isFinalSet}
          nextExercise={nextExercise}
          onSkipRest={timer.skip}
          onDeleteLastSet={deleteLastSet}
          onFinishWorkout={handleFinishWorkout}
          onToggleMinimize={() => setIsRestMinimized(true)}
          onGoToNextExercise={
            nextExercise
              ? () => {
                  timer.skip();
                  goToNextExercise();
                }
              : undefined
          }
        />

        {/* PR Overlay if hit on that set */}
        <PROverlay prData={activePR} onDismiss={dismissPR} />
      </main>
    );
  }

  return (
    <main className="h-full w-full overflow-y-auto overflow-x-hidden bg-[#fafaf8] text-zinc-900 p-4 pb-12 max-w-md mx-auto font-sans flex flex-col justify-between select-none">
      {/* Floating Developer Rest Timer Bar when Minimized */}
      {timer.isActive && isRestMinimized && (
        <aside
          aria-label="Rest timer minimized"
          className="sticky top-0 z-30 mb-3 w-full shadow-lg pointer-events-auto animate-in slide-in-from-top duration-200"
        >
          <div className="flex flex-col gap-2 p-3 rounded-2xl border border-amber-500/50 bg-zinc-950/95 backdrop-blur-md text-white shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-amber-300">
                  Rest: {Math.floor(timer.remaining / 60)}:{(timer.remaining % 60).toString().padStart(2, "0")}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-950 text-amber-400 border border-amber-800 font-mono">
                  SCROLLING ON
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsRestMinimized(false)}
                className="text-[11px] font-mono text-stone-200 hover:text-white px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 active:scale-95 transition-all cursor-pointer font-semibold"
              >
                ⬆️ Expand Timer
              </button>
            </div>

            <div className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-zinc-800/80">
              <div className="flex items-center gap-1 font-mono text-xs">
                <button
                  type="button"
                  onClick={() => timer.accelerateTimer(5)}
                  className="px-2 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 text-amber-300 border border-amber-600/30 text-[11px] cursor-pointer"
                >
                  5s Left
                </button>
                <button
                  type="button"
                  onClick={() => timer.accelerateTimer(10)}
                  className="px-2 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 text-amber-300 border border-amber-600/30 text-[11px] cursor-pointer"
                >
                  10s Left
                </button>
                <button
                  type="button"
                  onClick={timer.completeTimerNow}
                  className="px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-[11px] cursor-pointer"
                >
                  Done
                </button>
              </div>
              <div className="flex items-center gap-1 font-mono">
                <button
                  type="button"
                  onClick={() => timer.addTime(30)}
                  className="px-2 py-1 rounded-md bg-zinc-900 text-stone-300 hover:text-white text-[11px] border border-zinc-800 cursor-pointer"
                >
                  +30s
                </button>
                <button
                  type="button"
                  onClick={timer.skip}
                  className="px-2 py-1 rounded-md bg-white text-zinc-950 text-[11px] font-bold cursor-pointer"
                >
                  Ready
                </button>
              </div>
            </div>
          </div>
        </aside>
      )}

      {/* Upper Context Header */}
      <div>
        <header className="flex items-center justify-between pb-3 border-b border-stone-200/80 text-xs font-mono">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href="/"
              className="text-stone-400 hover:text-zinc-900 transition-colors p-1 -m-1"
              title="Return to dashboard"
            >
              ←
            </Link>
            <span className="text-zinc-700 uppercase font-bold tracking-wider truncate max-w-[140px] sm:max-w-[200px]">
              {routine.name || routine.dayName}
            </span>
            <span className="text-stone-300">•</span>
            <span className="text-stone-500 shrink-0">
              {currentExerciseIndex + 1} of {exercises.length}
            </span>
          </div>

          <button
            type="button"
            onClick={handleFinishWorkout}
            className="text-[10px] font-mono font-bold uppercase tracking-wider text-zinc-700 hover:text-black bg-stone-100 hover:bg-stone-200 border border-stone-200/80 px-2.5 py-1.5 rounded-lg active:scale-95 transition-all cursor-pointer shadow-xs min-h-[32px] shrink-0 flex items-center justify-center"
          >
            Finish Workout
          </button>
        </header>

        {/* Active Exercise Heading & Target */}
        <section className="pt-4 pb-2.5 space-y-1">
          <div className="flex items-baseline gap-2">
            <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-zinc-950 leading-tight">
              {currentExercise.name}
            </h1>
            {isBodyweight && (
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-stone-200 text-stone-700 shrink-0 self-center">
                BW
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 pt-0.5 flex-wrap font-mono text-xs">
            <span className="font-bold text-zinc-800">
              Target:{" "}
              {isTimed
                ? targetSetsCount
                  ? `${targetSetsCount} × ${targetDurationSeconds}s`
                  : `${targetDurationSeconds}s`
                : targetSetsCount
                ? `${targetSetsCount} × ${currentExercise.targetReps}`
                : `${currentExercise.targetReps} reps`}
            </span>
            {isBodyweight && (
              <>
                <span className="text-stone-300">•</span>
                <span className="text-stone-500">
                  BW:{" "}
                  {typeof activeUser?.bodyweight === "number"
                    ? `${activeUser.bodyweight} lbs`
                    : "Not set"}
                </span>
              </>
            )}
            {currentExercise.coachingCue && (
              <>
                <span className="text-stone-300">•</span>
                <span className="text-[11px] text-stone-500 line-clamp-1 italic">
                  💡 {currentExercise.coachingCue}
                </span>
              </>
            )}
          </div>
        </section>

        {/* Previous Performance Telemetry */}
        <section className="py-2 border-t border-stone-200/80 font-mono space-y-1">
          <span className="text-[10px] uppercase tracking-widest text-stone-400 font-semibold block">
            Previous:
          </span>

          {previousSessionSets.length > 0 ? (
            <div className="space-y-0.5 text-xs text-stone-600 font-medium">
              {previousSessionSets.map((s, idx) => (
                <div key={s.id || idx} className="flex items-center gap-2 tabular-nums">
                  <span className="text-stone-400 text-[11px]">Set {s.setNumber}:</span>
                  <span className="font-semibold text-stone-700">
                    {formatSetSummary(s, isBodyweight)}
                  </span>
                </div>
              ))}
            </div>
          ) : previousSet ? (
            <div className="text-xs text-stone-700 font-medium tabular-nums flex items-center gap-2">
              <span className="text-stone-400 text-[11px]">Last:</span>
              <span className="font-semibold text-stone-700">
                {formatSetSummary(previousSet, isBodyweight)}
              </span>
            </div>
          ) : (
            <p className="text-xs text-stone-400 italic">
              First time logging this exercise
            </p>
          )}
        </section>

        {/* Today's Completed Sets & Progression */}
        <section className="py-2.5 border-t border-stone-200/80 font-mono space-y-1.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-[10px] uppercase tracking-widest text-stone-400 font-semibold block">
                Today:
              </span>
              <span className="text-xs font-bold text-zinc-900">
                {currentSetProgressText}
              </span>
            </div>
            {currentExerciseSets.length > 0 && (
              <button
                type="button"
                onClick={deleteLastSet}
                className="text-xs text-stone-400 hover:text-rose-600 transition-colors cursor-pointer"
                title="Undo last set"
              >
                Undo
              </button>
            )}
          </div>

          <div className="space-y-1 text-xs font-mono">
            {/* Completed Sets */}
            {currentExerciseSets.map((s) => (
              <div
                key={s.id || s.setNumber}
                className="flex items-center justify-between py-1.5 px-3 rounded-lg bg-stone-100/80 border border-stone-200/70 tabular-nums text-zinc-900"
              >
                <div className="flex items-center gap-2">
                  <span className="text-emerald-700 font-bold text-xs">✓</span>
                  <span className="font-medium text-stone-500 text-xs">
                    Set {s.setNumber}
                  </span>
                  <span className="text-stone-300">•</span>
                  <span className="font-bold text-zinc-900 text-xs">
                    {formatSetSummary(s, isBodyweight)}
                  </span>
                </div>
              </div>
            ))}

            {/* Current Pending Set (within target) */}
            {!isTargetMet && (
              <div className="flex items-center gap-2 py-1.5 px-3 rounded-lg bg-stone-50/70 border border-dashed border-stone-300 tabular-nums text-stone-600">
                <span className="text-stone-400 text-xs">○</span>
                <span className="font-bold text-xs text-zinc-800">
                  {currentSetProgressText}
                </span>
                <span className="text-[10px] text-stone-400 uppercase tracking-wider font-semibold ml-1">
                  (current)
                </span>
              </div>
            )}

            {/* Target Reached Status */}
            {isTargetMet && (
              <div className="flex items-center justify-between py-1.5 px-3 rounded-lg bg-emerald-50/80 border border-emerald-200 text-emerald-900 text-xs font-medium">
                <div className="flex items-center gap-1.5">
                  <span className="text-emerald-700 font-bold text-xs">✓</span>
                  <span className="font-semibold">Target reached ({targetSetsCount} of {targetSetsCount} sets completed)</span>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Natural Transition when Target Reached */}
        {isTargetMet && (
          <div className="pt-2">
            {isLastExercise ? (
              <button
                type="button"
                onClick={handleFinishWorkout}
                className="w-full h-12 rounded-xl bg-zinc-900 hover:bg-zinc-800 active:scale-98 text-white font-mono font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
              >
                <span>Finish Workout</span>
                <span>✓</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={goToNextExercise}
                className="w-full h-12 rounded-xl bg-zinc-900 hover:bg-zinc-800 active:scale-98 text-white font-mono font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
              >
                <span>Next Exercise →</span>
              </button>
            )}
          </div>
        )}

        {/* Timed Set Timer OR Rapid Rep-Based Set Logging Bar */}
        {isTimed ? (
          <TimedExerciseTimer
            key={`${currentExercise.id}-${currentSetNumber}`}
            headline={currentSetHeadline}
            isBodyweight={isBodyweight}
            initialWeight={weight || "0"}
            initialDurationSeconds={
              lastLoggedSet?.durationSeconds ??
              previousSet?.durationSeconds ??
              targetDurationSeconds
            }
            isSubmitting={isSubmitting}
            validationError={validationError}
            onLogTimedSet={handleLogTimedSet}
          />
        ) : (
          <form onSubmit={handleLogSet} className="pt-2.5 space-y-1.5">
          {validationError && (
            <p className="text-xs font-mono text-rose-600 font-medium">{validationError}</p>
          )}

          {/* Form Context Header */}
          <div className="flex items-baseline justify-between gap-1 font-mono">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-900 shrink-0">
              {currentSetHeadline}
            </span>
            <span className="text-[10px] text-stone-400 tracking-tight text-right truncate">
              Log each set as you complete it.
            </span>
          </div>

          <div className="flex items-end gap-2">
            {/* Weight / Load Input */}
            <div className="flex-1 min-w-0">
              <label
                htmlFor="weight-input"
                className="block text-[10px] font-mono uppercase tracking-widest text-stone-500 font-semibold mb-1 pl-0.5"
              >
                {isBodyweight ? "Added Weight (lbs)" : "Weight"}
              </label>
              <div className="relative">
                <input
                  id="weight-input"
                  type="number"
                  step="any"
                  min="0"
                  inputMode="decimal"
                  placeholder="0"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  className="w-full h-14 bg-white border-2 border-stone-300 hover:border-stone-400 focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 rounded-xl pr-8 pl-3 font-mono font-bold text-2xl text-center text-zinc-950 placeholder:text-stone-300 placeholder:text-xl placeholder:font-normal transition-colors shadow-xs cursor-text"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-stone-400 pointer-events-none font-medium select-none">
                  {isBodyweight ? "+lbs" : "lbs"}
                </span>
              </div>
            </div>

            {/* Reps Input */}
            <div className="w-20 sm:w-24 shrink-0">
              <label
                htmlFor="reps-input"
                className="block text-[10px] font-mono uppercase tracking-widest text-stone-500 font-semibold mb-1 pl-0.5"
              >
                Reps
              </label>
              <div className="relative">
                <input
                  id="reps-input"
                  type="number"
                  min="1"
                  step="1"
                  inputMode="numeric"
                  placeholder="0"
                  value={reps}
                  onChange={(e) => setReps(e.target.value)}
                  className="w-full h-14 bg-white border-2 border-stone-300 hover:border-stone-400 focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 rounded-xl pr-9 pl-2 font-mono font-bold text-2xl text-center text-zinc-950 placeholder:text-stone-300 placeholder:text-xl placeholder:font-normal transition-colors shadow-xs cursor-text"
                />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-stone-400 pointer-events-none font-medium select-none">
                  reps
                </span>
              </div>
            </div>

            {/* LOG SET Action Button */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="h-14 px-3.5 sm:px-5 rounded-xl bg-zinc-900 hover:bg-zinc-800 active:scale-95 text-white font-mono font-bold text-xs uppercase tracking-wider shadow-xs transition-all cursor-pointer disabled:opacity-50 min-w-[84px] sm:min-w-[96px] shrink-0 flex items-center justify-center"
            >
              LOG SET
            </button>
          </div>
        </form>
        )}
      </div>

      {/* Navigation Footer */}
      <footer className="pt-5 space-y-2.5">
        {/* Compact Exercise Dots / Selector */}
        <div className="flex items-center justify-center gap-1.5">
          {exercises.map((ex, idx) => {
            const isActive = idx === currentExerciseIndex;
            const exSets = sessionSets?.filter((s) => s.exerciseId === ex.id) || [];
            const exTarget = typeof ex.targetSets === "number" && ex.targetSets > 0 ? ex.targetSets : null;
            const isDone = exTarget ? exSets.length >= exTarget : exSets.length > 0;

            return (
              <button
                key={ex.id}
                type="button"
                onClick={() => goToExercise(idx)}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  isActive
                    ? "w-7 bg-zinc-900"
                    : isDone
                    ? "w-1.5 bg-emerald-600"
                    : "w-1.5 bg-stone-300 hover:bg-stone-400"
                }`}
                title={ex.name}
              />
            );
          })}
        </div>

        {/* Prev / Next Controls */}
        <div className="flex items-center justify-between text-xs font-mono">
          <button
            type="button"
            onClick={goToPreviousExercise}
            disabled={isFirstExercise}
            className="h-10 px-3 rounded-lg text-stone-400 hover:text-zinc-900 disabled:opacity-20 uppercase font-semibold text-xs tracking-wider transition-colors cursor-pointer flex items-center justify-center min-h-[40px]"
          >
            ← Prev
          </button>

          {isLastExercise ? (
            <button
              type="button"
              onClick={handleFinishWorkout}
              className="h-10 px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 active:scale-95 text-white font-mono font-bold uppercase tracking-wider text-xs flex items-center justify-center gap-1.5 shadow-xs transition-all cursor-pointer min-h-[40px]"
            >
              <span>Finish Workout</span>
              <span>✓</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={goToNextExercise}
              className="h-10 px-3 rounded-lg text-zinc-800 hover:text-black font-bold uppercase tracking-wider text-xs transition-colors cursor-pointer flex items-center justify-center min-h-[40px]"
            >
              Next Exercise →
            </button>
          )}
        </div>
      </footer>

      {/* Personal Record Accomplishment Overlay */}
      <PROverlay prData={activePR} onDismiss={dismissPR} />
    </main>
  );
}
