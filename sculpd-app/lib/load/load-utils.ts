// lib/load/load-utils.ts
import { Exercise, RoutineExerciseConfig, WorkoutSessionExerciseSnapshot, WorkoutSet } from "@/types/models";

/**
 * Determines whether an exercise tracks hold/work duration in seconds rather than reps.
 */
export function isTimedExercise(
  exercise?:
    | Exercise
    | RoutineExerciseConfig
    | WorkoutSessionExerciseSnapshot
    | { trackingMode?: string; isTimed?: boolean; targetDurationSeconds?: number }
    | null
): boolean {
  if (!exercise) return false;
  if ("trackingMode" in exercise && exercise.trackingMode === "time") return true;
  if ("isTimed" in exercise && exercise.isTimed === true) return true;
  return false;
}

/**
 * Normalizes a rest duration in whole seconds. Allows 0 or any positive integer (no artificial minimum).
 */
export function normalizeRestSeconds(value: unknown, fallback = 90): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, Math.round(value));
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return Math.max(0, Math.round(parsed));
    }
  }
  return fallback;
}

/**
 * Normalizes a timed set duration in whole seconds. Allows any positive integer >= 1 (no artificial minimum).
 */
export function normalizeDurationSeconds(value: unknown, fallback = 30): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(1, Math.round(value));
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return Math.max(1, Math.round(parsed));
    }
  }
  return fallback;
}

/**
 * Determines whether an exercise is a bodyweight movement based on its loadType or equipment.
 */
export function isBodyweightExercise(
  exercise?:
    | Exercise
    | RoutineExerciseConfig
    | WorkoutSessionExerciseSnapshot
    | { loadType?: string; equipment?: string }
    | null
): boolean {
  if (!exercise) return false;
  if (exercise.loadType === "bodyweight") return true;
  if ("equipment" in exercise && exercise.equipment) {
    return exercise.equipment.toLowerCase() === "bodyweight";
  }
  return false;
}

/**
 * Calculates the effective total load for an exercise set:
 * - For bodyweight exercises: bodyweight + addedWeight (e.g. 195 + 15 = 210 lbs; or 195 + 0 = 195 lbs).
 * - For standard weighted exercises: set.weight (e.g. 185 lbs).
 *
 * Guaranteed backward-compatible with legacy historical sets.
 */
export function getEffectiveLoad(set?: {
  weight?: number;
  reps?: number;
  bodyweight?: number | null;
  addedWeight?: number | null;
} | null): number {
  if (!set) return 0;
  if (typeof set.bodyweight === "number" && set.bodyweight > 0) {
    const added =
      typeof set.addedWeight === "number"
        ? set.addedWeight
        : typeof set.weight === "number" && !isNaN(set.weight)
        ? set.weight
        : 0;
    return set.bodyweight + added;
  }
  return typeof set.weight === "number" && !isNaN(set.weight) ? set.weight : 0;
}

/**
 * Formats the load label for display on the gym floor:
 * - Bodyweight with added weight: "BW + 15 lbs"
 * - Pure bodyweight: "BW"
 * - Standard weighted: "185 lbs"
 */
export function formatSetLoad(
  set?: {
    weight?: number;
    reps?: number;
    bodyweight?: number | null;
    addedWeight?: number | null;
  } | null,
  isBodyweight?: boolean
): string {
  if (!set) return "";
  const isBW =
    isBodyweight || (typeof set.bodyweight === "number" && set.bodyweight > 0);

  if (isBW) {
    const added =
      typeof set.addedWeight === "number"
        ? set.addedWeight
        : typeof set.weight === "number"
        ? set.weight
        : 0;

    if (added > 0) {
      return `BW + ${added} lbs`;
    }
    return "BW";
  }

  return `${typeof set.weight === "number" ? set.weight : 0} lbs`;
}

/**
 * Formats a completed set summary, e.g. "BW + 15 lbs × 8", "185 lbs × 5", or "BW × 45s".
 */
export function formatSetSummary(
  set?: {
    weight?: number;
    reps?: number;
    durationSeconds?: number | null;
    bodyweight?: number | null;
    addedWeight?: number | null;
  } | null,
  isBodyweight?: boolean
): string {
  if (!set) return "";
  const loadStr = formatSetLoad(set, isBodyweight);
  if (typeof set.durationSeconds === "number" && set.durationSeconds > 0) {
    return `${loadStr} × ${set.durationSeconds}s`;
  }
  const repsStr = typeof set.reps === "number" ? set.reps : 0;
  return `${loadStr} × ${repsStr}`;
}

/**
 * Generates clear, unambiguous set progress text for the user:
 * - When target sets are defined and set <= target: "Set 1 of 3", "Set 2 of 3"
 * - When target sets are exceeded (extra sets): "Set 4"
 * - When no target is configured: "Set 1", "Set 2"
 */
export function getSetProgressLabel(
  currentSetNumber: number,
  targetSets?: number | null
): string {
  if (typeof targetSets === "number" && targetSets > 0) {
    if (currentSetNumber <= targetSets) {
      return `Set ${currentSetNumber} of ${targetSets}`;
    }
    return `Set ${currentSetNumber}`;
  }
  return `Set ${currentSetNumber}`;
}

/**
 * Headline for the set logging form:
 * - Within target: "Set 1 of 3"
 * - Extra set beyond target: "Set 4 (Extra)"
 * - No target: "Set 1"
 */
export function getSetProgressHeadline(
  currentSetNumber: number,
  targetSets?: number | null
): string {
  if (typeof targetSets === "number" && targetSets > 0) {
    if (currentSetNumber <= targetSets) {
      return `Set ${currentSetNumber} of ${targetSets}`;
    }
    return `Set ${currentSetNumber} (Extra)`;
  }
  return `Set ${currentSetNumber}`;
}

/**
 * Checks whether the configured target set count has been reached.
 */
export function isTargetReached(
  completedSetsCount: number,
  targetSets?: number | null
): boolean {
  return typeof targetSets === "number" && targetSets > 0 && completedSetsCount >= targetSets;
}
