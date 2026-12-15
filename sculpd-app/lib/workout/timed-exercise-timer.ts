// lib/workout/timed-exercise-timer.ts

export const PREP_COUNTDOWN_SECONDS = 3;

export type TimedTimerPhase = "idle" | "prep" | "work" | "paused";

export type TimedTimerTickEvent =
  | "none"
  | "prep_tick"
  | "work_started"
  | "work_completed";

export interface TimedTimerSnapshot {
  phase: TimedTimerPhase;
  pausedFromPhase: "prep" | "work" | null;
  targetSeconds: number;
  prepRemaining: number;
  workRemaining: number;
  elapsedWorkSeconds: number;
  phaseEndsAtMs: number | null;
  pausedRemainingMs: number | null;
}

export function createInitialTimedTimer(
  targetSeconds: number
): TimedTimerSnapshot {
  const safeTarget = Math.max(1, Math.round(targetSeconds || 30));
  return {
    phase: "idle",
    pausedFromPhase: null,
    targetSeconds: safeTarget,
    prepRemaining: PREP_COUNTDOWN_SECONDS,
    workRemaining: safeTarget,
    elapsedWorkSeconds: 0,
    phaseEndsAtMs: null,
    pausedRemainingMs: null,
  };
}

export function setTimedTimerTargetSeconds(
  state: TimedTimerSnapshot,
  targetSeconds: number
): TimedTimerSnapshot {
  if (state.phase !== "idle") return state;
  return createInitialTimedTimer(targetSeconds);
}

/**
 * Initiates the 3-second preparation countdown ("Get ready: 3... 2... 1")
 * anchored to Date.now() so the clock never drifts.
 */
export function startTimedTimer(
  state: TimedTimerSnapshot,
  nowMs: number = Date.now()
): TimedTimerSnapshot {
  const safeTarget = Math.max(1, Math.round(state.targetSeconds || 30));
  return {
    phase: "prep",
    pausedFromPhase: null,
    targetSeconds: safeTarget,
    prepRemaining: PREP_COUNTDOWN_SECONDS,
    workRemaining: safeTarget,
    elapsedWorkSeconds: 0,
    phaseEndsAtMs: nowMs + PREP_COUNTDOWN_SECONDS * 1000,
    pausedRemainingMs: null,
  };
}

/**
 * Advances the timer using timestamp-based deltas.
 * Automatically transitions from 3s prep -> active work -> completion.
 */
export function tickTimedTimer(
  state: TimedTimerSnapshot,
  nowMs: number = Date.now()
): { next: TimedTimerSnapshot; event: TimedTimerTickEvent } {
  if (
    state.phase === "idle" ||
    state.phase === "paused" ||
    state.phaseEndsAtMs === null
  ) {
    return { next: state, event: "none" };
  }

  if (state.phase === "prep") {
    const remainingMs = state.phaseEndsAtMs - nowMs;
    if (remainingMs > 0) {
      const prepRemaining = Math.max(1, Math.ceil(remainingMs / 1000));
      return {
        next: {
          ...state,
          prepRemaining,
        },
        event: prepRemaining !== state.prepRemaining ? "prep_tick" : "none",
      };
    }

    // Carry over exact prep end timestamp to avoid drift at prep -> work boundary
    const workEndsAtMs = state.phaseEndsAtMs + state.targetSeconds * 1000;
    const workRemainingMs = workEndsAtMs - nowMs;

    if (workRemainingMs <= 0) {
      return {
        next: {
          ...state,
          phase: "idle",
          pausedFromPhase: null,
          prepRemaining: 0,
          workRemaining: 0,
          elapsedWorkSeconds: state.targetSeconds,
          phaseEndsAtMs: null,
          pausedRemainingMs: null,
        },
        event: "work_completed",
      };
    }

    const workRemaining = Math.max(1, Math.ceil(workRemainingMs / 1000));
    const elapsedWorkSeconds = Math.max(0, state.targetSeconds - workRemaining);

    return {
      next: {
        ...state,
        phase: "work",
        pausedFromPhase: null,
        prepRemaining: 0,
        workRemaining,
        elapsedWorkSeconds,
        phaseEndsAtMs: workEndsAtMs,
        pausedRemainingMs: null,
      },
      event: "work_started",
    };
  }

  // Active work phase
  const remainingMs = state.phaseEndsAtMs - nowMs;
  if (remainingMs <= 0) {
    return {
      next: {
        ...state,
        phase: "idle",
        pausedFromPhase: null,
        workRemaining: 0,
        elapsedWorkSeconds: state.targetSeconds,
        phaseEndsAtMs: null,
        pausedRemainingMs: null,
      },
      event: "work_completed",
    };
  }

  const workRemaining = Math.max(1, Math.ceil(remainingMs / 1000));
  const elapsedWorkSeconds = Math.max(0, state.targetSeconds - workRemaining);

  return {
    next: {
      ...state,
      workRemaining,
      elapsedWorkSeconds,
    },
    event: "none",
  };
}

export function pauseTimedTimer(
  state: TimedTimerSnapshot,
  nowMs: number = Date.now()
): TimedTimerSnapshot {
  if (state.phase !== "prep" && state.phase !== "work") {
    return state;
  }
  const remainingMs = state.phaseEndsAtMs
    ? Math.max(0, state.phaseEndsAtMs - nowMs)
    : 0;
  return {
    ...state,
    phase: "paused",
    pausedFromPhase: state.phase,
    phaseEndsAtMs: null,
    pausedRemainingMs: remainingMs,
  };
}

export function resumeTimedTimer(
  state: TimedTimerSnapshot,
  nowMs: number = Date.now()
): TimedTimerSnapshot {
  if (state.phase !== "paused" || !state.pausedFromPhase) {
    return state;
  }
  const remainingMs = Math.max(0, state.pausedRemainingMs ?? 0);
  return {
    ...state,
    phase: state.pausedFromPhase,
    pausedFromPhase: null,
    phaseEndsAtMs: nowMs + remainingMs,
    pausedRemainingMs: null,
  };
}

export function resetTimedTimer(
  state: TimedTimerSnapshot
): TimedTimerSnapshot {
  return createInitialTimedTimer(state.targetSeconds);
}

/**
 * Computes completed whole seconds when the athlete finishes early or logs immediately.
 */
export function getCompletedDurationForEarlyFinish(
  state: TimedTimerSnapshot,
  nowMs: number = Date.now()
): number {
  if (state.phase === "work" && state.phaseEndsAtMs !== null) {
    const remainingMs = Math.max(0, state.phaseEndsAtMs - nowMs);
    const elapsedSec = Math.round(
      (state.targetSeconds * 1000 - remainingMs) / 1000
    );
    return Math.max(1, Math.min(state.targetSeconds, elapsedSec));
  }

  if (state.phase === "paused" && state.pausedFromPhase === "work") {
    const remainingMs = Math.max(0, state.pausedRemainingMs ?? 0);
    const elapsedSec = Math.round(
      (state.targetSeconds * 1000 - remainingMs) / 1000
    );
    return Math.max(1, Math.min(state.targetSeconds, elapsedSec));
  }

  return Math.max(1, state.targetSeconds);
}
