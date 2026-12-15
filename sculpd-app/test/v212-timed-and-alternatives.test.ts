// test/v212-timed-and-alternatives.test.ts
import "fake-indexeddb/auto";
import fs from "fs";
import path from "path";
import { db } from "../lib/db/index";
import { APP_VERSION } from "../lib/db/backup";
import { createUser } from "../lib/db/user-repository";
import { createCustomExercise } from "../lib/db/exercise-repository";
import { createRoutine, updateRoutine } from "../lib/db/routine-repository";
import {
  startWorkoutSession,
  logUserSet,
  completeWorkoutSession,
  getUserSetsForSession,
} from "../lib/db/workout-repository";
import {
  formatSetSummary,
  isTimedExercise,
  normalizeDurationSeconds,
  normalizeRestSeconds,
} from "../lib/load/load-utils";
import { detectPersonalRecord } from "../lib/pr/pr-detector";
import {
  PREP_COUNTDOWN_SECONDS,
  createInitialTimedTimer,
  startTimedTimer,
  tickTimedTimer,
  pauseTimedTimer,
  resumeTimedTimer,
  resetTimedTimer,
  getCompletedDurationForEarlyFinish,
} from "../lib/workout/timed-exercise-timer";
import {
  recordFitnessAlternative,
  deleteFitnessAlternative,
  getMonthlyAccountabilitySummary,
} from "../lib/accountability/accountability-service";
import { getCalendarMonthData } from "../lib/calendar/calendar-service";
import { createSessionToken } from "../lib/auth/session-token";
import { pushPendingMutations } from "../lib/sync/sync-client";
import { POST } from "../app/api/sync/push/route";

process.env.MONGODB_URI = "mongodb://mock-cloud-atlas:27017/sculpd";

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`❌ Assertion Failed: ${message}`);
  }
  console.log(`  ✓ ${message}`);
}

class MockMongoCollection {
  private store: Map<string, any> = new Map();

  async createIndex() {
    return "ok";
  }

  async findOne(query: Record<string, any>) {
    for (const doc of this.store.values()) {
      if (query.id && doc.id !== query.id) continue;
      if (query.userId && doc.userId !== query.userId) continue;
      return JSON.parse(JSON.stringify(doc));
    }
    return null;
  }

  async updateOne(
    query: Record<string, any>,
    update: { $set: any },
    options?: { upsert?: boolean }
  ) {
    for (const [key, doc] of this.store.entries()) {
      if (query.id && doc.id === query.id) {
        if (query.$or) {
          const matchesOr = query.$or.some((cond: any) => {
            if (cond.updatedAt?.$exists === false) return doc.updatedAt === undefined;
            if (cond.updatedAt?.$lte !== undefined) return doc.updatedAt <= cond.updatedAt.$lte;
            return true;
          });
          if (!matchesOr) return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
        }
        this.store.set(key, { ...doc, ...update.$set });
        return { matchedCount: 1, modifiedCount: 1, upsertedCount: 0 };
      }
    }
    if (options?.upsert) {
      const id = update.$set?.id || query.id;
      const doc = { ...query, ...update.$set, id };
      delete doc.$or;
      this.store.set(id, doc);
      return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
    }
    return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
  }

  get(id: string) {
    const doc = this.store.get(id);
    return doc ? JSON.parse(JSON.stringify(doc)) : undefined;
  }
}

const mockSessions = new MockMongoCollection();
const mockSets = new MockMongoCollection();
const mockRoutines = new MockMongoCollection();
const mockRoutineExercises = new MockMongoCollection();
const mockUsers = new MockMongoCollection();
const mockExercises = new MockMongoCollection();
const mockPushSubscriptions = new MockMongoCollection();
const mockRestNotifications = new MockMongoCollection();
const mockFitnessAlternatives = new MockMongoCollection();

const mockDb = {
  collection: (name: string) => {
    switch (name) {
      case "workout_sessions":
        return mockSessions;
      case "sets":
        return mockSets;
      case "routines":
        return mockRoutines;
      case "routine_exercises":
        return mockRoutineExercises;
      case "users":
        return mockUsers;
      case "exercises":
        return mockExercises;
      case "push_subscriptions":
        return mockPushSubscriptions;
      case "rest_notifications":
        return mockRestNotifications;
      case "fitness_alternatives":
        return mockFitnessAlternatives;
      default:
        throw new Error(`Unknown collection: ${name}`);
    }
  },
};

(global as any)._mongoClientPromise = Promise.resolve({
  db: () => mockDb,
});

const originalFetch = globalThis.fetch;
globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = typeof input === "string" ? input : input.toString();
  if (url.includes("/api/sync/push")) {
    const req = new Request("http://localhost:3000/api/sync/push", {
      method: init?.method || "POST",
      headers: new Headers(init?.headers as any),
      body: init?.body,
    });
    return POST(req);
  }
  return originalFetch(input, init);
};

async function runV212Tests() {
  console.log("\n========================================================");
  console.log("SCULP'D v2.1.2: TIMED EXERCISES, NO MINIMUMS & ALT DELETE");
  console.log("========================================================\n");

  console.log("--- 1. Version 2.1.2 Metadata ---");
  assert(APP_VERSION === "2.1.2", "APP_VERSION updated to 2.1.2");
  const pkgJson = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8")
  );
  assert(pkgJson.version === "2.1.2", "package.json version is 2.1.2");
  const swSource = fs.readFileSync(
    path.join(process.cwd(), "public/sw.js"),
    "utf8"
  );
  assert(
    swSource.includes('CACHE_VERSION = "sculpd-v2.1.2"'),
    "Service Worker CACHE_VERSION updated to sculpd-v2.1.2"
  );

  await db.delete();
  await db.open();

  const user = await createUser({
    displayName: "V212 Athlete",
    pin: "1357",
    avatarColor: "emerald",
    bodyweight: 180,
  });
  const token = await createSessionToken(user.id);

  console.log("\n--- 2. Timed Exercise Creation & Sub-60s / Zero Rest Limits ---");
  assert(normalizeDurationSeconds(1, 30) === 1, "Allows 1s minimum hold duration");
  assert(normalizeDurationSeconds(15, 30) === 15, "Allows sub-60s hold duration (15s)");
  assert(normalizeRestSeconds(0, 90) === 0, "Allows 0s rest duration without snapping to 90");
  assert(normalizeRestSeconds(20, 90) === 20, "Allows sub-60s rest duration (20s)");

  const timedEx = await createCustomExercise(user.id, {
    name: "Dead Hang",
    category: "Back",
    equipment: "Bodyweight",
    loadType: "bodyweight",
    trackingMode: "time",
    targetDurationSeconds: 15,
  });
  assert(isTimedExercise(timedEx), "Custom exercise stored with trackingMode: time");
  assert(timedEx.targetDurationSeconds === 15, "Custom timed exercise preserves 15s (< 60s) target");

  const repEx = await createCustomExercise(user.id, {
    name: "Incline Press",
    category: "Chest",
    equipment: "Barbell",
    loadType: "weighted",
  });
  assert(!isTimedExercise(repEx), "Standard custom exercise defaults to rep-based mode");

  const routine = await createRoutine(user.id, {
    name: "Core & Mobility",
    exercises: [
      {
        exerciseId: timedEx.id,
        targetSets: 2,
        targetReps: "15s",
        restSeconds: 15,
        loadType: "bodyweight",
        trackingMode: "time",
        targetDurationSeconds: 15,
      },
      {
        exerciseId: repEx.id,
        targetSets: 2,
        targetReps: "8-10",
        restSeconds: 0,
        loadType: "weighted",
      },
    ],
  });

  const session = await startWorkoutSession(user.id, routine.id);
  assert(
    session.exerciseSnapshots?.[0]?.trackingMode === "time" &&
      session.exerciseSnapshots?.[0]?.targetDurationSeconds === 15 &&
      session.exerciseSnapshots?.[0]?.restSeconds === 15,
    "Session snapshot captures timed mode, 15s hold, and 15s rest"
  );
  assert(
    session.exerciseSnapshots?.[1]?.restSeconds === 0,
    "Session snapshot preserves 0s rest duration"
  );

  // Edit routine template afterwards: session snapshot must stay immutable
  await updateRoutine(user.id, routine.id, {
    exercises: [
      {
        exerciseId: timedEx.id,
        targetSets: 3,
        targetReps: "45s",
        restSeconds: 45,
        loadType: "bodyweight",
        trackingMode: "time",
        targetDurationSeconds: 45,
      },
    ],
  });
  const reloadedSession = await db.workoutSessions.get(session.id);
  assert(
    reloadedSession?.exerciseSnapshots?.[0]?.targetDurationSeconds === 15,
    "Historical session snapshot remains 15s after routine template edit"
  );

  // Log timed sets + rep set & check PR detection + formatting
  const timedSet1 = await logUserSet(user.id, session.id, timedEx.id, 0, 0, null, 180, 0, 15);
  assert(timedSet1.durationSeconds === 15, "Timed set records durationSeconds: 15");
  assert(formatSetSummary(timedSet1, true) === "BW × 15s", "Timed set formats as 'BW × 15s'");

  const repSet1 = await logUserSet(user.id, session.id, repEx.id, 185, 8);
  assert(formatSetSummary(repSet1, false) === "185 lbs × 8", "Rep-based set formats identically");

  await completeWorkoutSession(user.id, session.id);

  // Second session beats timed hold (25s > 15s) -> duration PR
  const prCheck = detectPersonalRecord(
    { weight: 0, reps: 0, durationSeconds: 25, bodyweight: 180, addedWeight: 0 },
    "Dead Hang",
    [timedSet1],
    true
  );
  assert(prCheck.isPR && prCheck.prType === "duration", "Timed duration PR detected");
  assert(prCheck.badgeText === "+10s", "Timed PR badge shows +10s");

  console.log("\n--- 3. 3-Second Prep Countdown & Active Timer State Machine ---");
  let timer = createInitialTimedTimer(20);
  assert(timer.phase === "idle" && timer.targetSeconds === 20, "Initial timer idle at 20s");

  const t0 = 1_000_000;
  timer = startTimedTimer(timer, t0);
  assert(
    timer.phase === "prep" && timer.prepRemaining === PREP_COUNTDOWN_SECONDS,
    "Start initiates 3-second prep countdown"
  );

  let tick1 = tickTimedTimer(timer, t0 + 1100);
  timer = tick1.next;
  assert(
    tick1.event === "prep_tick" && timer.phase === "prep" && timer.prepRemaining === 2,
    "Prep ticks cleanly from 3 -> 2"
  );

  // Pause & resume during prep
  timer = pauseTimedTimer(timer, t0 + 1500);
  assert(timer.phase === "paused" && timer.pausedFromPhase === "prep", "Pauses cleanly during prep");
  timer = resumeTimedTimer(timer, t0 + 5000);
  assert(timer.phase === "prep", "Resumes back into prep with remaining time intact");

  // Advance past remaining 1.5s of prep -> transitions to active work
  const workTransition = tickTimedTimer(timer, t0 + 6600);
  timer = workTransition.next;
  assert(
    workTransition.event === "work_started" &&
      timer.phase === "work" &&
      timer.workRemaining === 20,
    "Prep completion transitions cleanly into 20s active work interval"
  );

  // Advance 7s into work, test Finish Early duration calculation
  const midWork = tickTimedTimer(timer, timer.phaseEndsAtMs! - 13000);
  timer = midWork.next;
  assert(timer.workRemaining === 13, "Work countdown reflects Date.now() delta accurately");
  const earlySec = getCompletedDurationForEarlyFinish(timer, timer.phaseEndsAtMs! - 13000);
  assert(earlySec === 7, "Finish Early computes exact elapsed 7s");

  // Complete full work interval
  const doneWork = tickTimedTimer(timer, timer.phaseEndsAtMs! + 10);
  assert(
    doneWork.event === "work_completed" &&
      doneWork.next.phase === "idle" &&
      doneWork.next.elapsedWorkSeconds === 20,
    "Work completion emits work_completed with full 20s elapsed"
  );

  // Reset restores initial state
  const reset = resetTimedTimer(timer);
  assert(reset.phase === "idle" && reset.workRemaining === 20, "Reset returns timer to idle 20s");

  console.log("\n--- 4. Alternate Workout Swipe-to-Delete & Sync Tombstones ---");
  const alt = await recordFitnessAlternative(user.id, {
    dateKey: "2026-11-15",
    activityType: "mobility",
    title: "Evening Mobility Flow",
    durationMinutes: 25,
  });
  assert(alt.skipEarned === true, "25m mobility alternative earns skip");

  await pushPendingMutations(user.id, token);
  assert(
    Boolean(mockFitnessAlternatives.get(alt.id)),
    "Alternative synced to MongoDB before deletion"
  );

  const calBefore = await getCalendarMonthData(user.id, 2026, 10);
  assert(
    (calBefore.alternativesByDate.get("2026-11-15") || []).length === 1,
    "Calendar displays logged alternate workout before deletion"
  );

  const delAltRes = await deleteFitnessAlternative(user.id, alt.id);
  assert(delAltRes === true, "deleteFitnessAlternative succeeded for owning user");

  const calAfter = await getCalendarMonthData(user.id, 2026, 10);
  assert(
    (calAfter.alternativesByDate.get("2026-11-15") || []).length === 0 &&
      !calAfter.daysWithAlternatives.has("2026-11-15"),
    "Calendar immediately removes alternate workout and day indicator"
  );

  const accAfter = await getMonthlyAccountabilitySummary(user.id, "2026-11");
  assert(
    accAfter.earnedSkipsTotal === 0 && accAfter.alternativesThisMonth.length === 0,
    "Accountability summary updates earned skips and alternatives list immediately"
  );

  await pushPendingMutations(user.id, token);
  assert(
    mockFitnessAlternatives.get(alt.id)?.isDeleted === true,
    "MongoDB fitness_alternatives record marked isDeleted: true tombstone"
  );

  // Historical completed workout session remains intact
  const savedSets = await getUserSetsForSession(user.id, session.id);
  assert(
    savedSets.length === 2,
    "Historical completed workout session and sets unaffected by alternate deletion"
  );

  console.log("\n========================================================");
  console.log("✅ ALL v2.1.2 TESTS PASSED 100%!");
  console.log("========================================================\n");
}

runV212Tests().catch((err) => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
