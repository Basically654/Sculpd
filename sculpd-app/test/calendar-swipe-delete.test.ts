// test/calendar-swipe-delete.test.ts
import "fake-indexeddb/auto";
import { db } from "../lib/db/index";
import { createUser } from "../lib/db/user-repository";
import { createRoutine } from "../lib/db/routine-repository";
import {
  backfillHistoricalWorkoutSession,
  deleteWorkoutSession,
  getUserSetsForSession,
  logUserSet,
} from "../lib/db/workout-repository";
import { getCalendarMonthData } from "../lib/calendar/calendar-service";
import {
  SWIPE_REVEAL_WIDTH,
  resolveDragAxis,
  clampSwipeOffset,
  resolveSwipeOutcome,
} from "../lib/calendar/swipe-gesture";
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
      headers: init?.headers,
      body: init?.body,
    });
    return POST(req);
  }
  return originalFetch(input, init);
};

async function runCalendarSwipeDeleteTests() {
  console.log("\n========================================================");
  console.log("SCULP'D 2.0: CALENDAR SWIPE-TO-DELETE TESTS");
  console.log("========================================================\n");

  console.log("--- 1. Swipe Axis Lock & Threshold Math ---");
  assert(resolveDragAxis(4, 3) === null, "Movement below slop does not lock axis");
  assert(resolveDragAxis(-6, 18) === "y", "Vertical movement locks y-axis so scrolling is not hijacked");
  assert(resolveDragAxis(-12, 12) === "y", "Equal |deltaX| and |deltaY| does not lock horizontal drag");
  assert(resolveDragAxis(-18, 5) === "x", "Horizontal movement with |deltaX| > |deltaY| locks x-axis");

  assert(clampSwipeOffset(40, 320) === 0, "Swiping right clamps cleanly at 0px");
  assert(clampSwipeOffset(-60, 320) === -60, "Left swipe within bounds preserves offset");

  assert(
    resolveSwipeOutcome({
      currentOffset: -20,
      startOffset: 0,
      deltaX: -20,
      containerWidth: 320,
    }) === "closed",
    "Small left swipe snaps back to closed 0px"
  );
  assert(
    resolveSwipeOutcome({
      currentOffset: -52,
      startOffset: 0,
      deltaX: -52,
      containerWidth: 320,
    }) === "open",
    "Partial left swipe reveals circular delete button"
  );
  assert(
    resolveSwipeOutcome({
      currentOffset: -220,
      startOffset: 0,
      deltaX: -220,
      containerWidth: 320,
    }) === "delete",
    "Full swipe past 65% width triggers confirmation modal"
  );
  assert(
    resolveSwipeOutcome({
      currentOffset: -SWIPE_REVEAL_WIDTH + 20,
      startOffset: -SWIPE_REVEAL_WIDTH,
      deltaX: 20,
      containerWidth: 320,
    }) === "closed",
    "Swiping right from revealed card snaps cleanly back to 0px"
  );

  console.log("\n--- 2. Calendar State Refresh & Sync Tombstones ---");
  await db.delete();
  await db.open();

  const user = await createUser({
    displayName: "Calendar Delete Athlete",
    pin: "2468",
    avatarColor: "emerald",
  });
  const token = await createSessionToken(user.id);
  const routine = await createRoutine(user.id, {
    daysOfWeek: ["Monday"],
    name: "Upper Push",
    exercises: [
      {
        exerciseId: "ex-bench",
        loadType: "weighted",
        targetSets: 2,
        targetReps: "5-8",
        restSeconds: 120,
      },
    ],
  });

  const sessionA = await backfillHistoricalWorkoutSession(user.id, {
    routineId: routine.id,
    historicalDate: "2026-11-12",
    durationMinutes: 40,
  });
  const setA = await logUserSet(user.id, sessionA.id, "ex-bench", 185, 5);

  const sessionB = await backfillHistoricalWorkoutSession(user.id, {
    routineId: routine.id,
    historicalDate: "2026-11-12",
    durationMinutes: 30,
  });
  await logUserSet(user.id, sessionB.id, "ex-bench", 135, 8);

  await pushPendingMutations(user.id, token);
  assert(Boolean(mockSessions.get(sessionA.id)), "Session A synced to remote before delete");
  assert(Boolean(mockSets.get(setA.id)), "Set A synced to remote before delete");
  assert(Boolean(mockSessions.get(sessionB.id)), "Session B synced to remote before delete");

  const novBefore = await getCalendarMonthData(user.id, 2026, 10);
  assert(
    (novBefore.sessionsByDate.get("2026-11-12") || []).length === 2,
    "Calendar shows 2 sessions on 2026-11-12 before deletion"
  );
  assert(
    novBefore.daysWithCompletedWorkouts.has("2026-11-12"),
    "Calendar day indicator active before deletion"
  );

  // Delete Session A
  const deletedA = await deleteWorkoutSession(user.id, sessionA.id);
  assert(deletedA === true, "deleteWorkoutSession succeeded for Session A");

  const novAfterA = await getCalendarMonthData(user.id, 2026, 10);
  const remainingOnDay = novAfterA.sessionsByDate.get("2026-11-12") || [];
  assert(remainingOnDay.length === 1, "Calendar list immediately drops to 1 session");
  assert(remainingOnDay[0].sessionId === sessionB.id, "Remaining session is Session B");
  assert(
    novAfterA.daysWithCompletedWorkouts.has("2026-11-12"),
    "Day indicator remains active while Session B exists"
  );
  assert(
    (await getUserSetsForSession(user.id, sessionA.id)).length === 0,
    "Associated sets for Session A removed from Dexie"
  );

  // Verify syncQueue contains tombstones and push updates remote MongoDB
  const pushAfterDelete = await pushPendingMutations(user.id, token);
  assert(pushAfterDelete.success === true, "Background sync push succeeded for delete mutations");
  const remoteSessionA = mockSessions.get(sessionA.id);
  const remoteSetA = mockSets.get(setA.id);
  assert(remoteSessionA?.isDeleted === true, "Remote MongoDB session marked isDeleted: true tombstone");
  assert(remoteSetA?.isDeleted === true, "Remote MongoDB set marked isDeleted: true tombstone");

  // Delete Session B (last workout on that day)
  const deletedB = await deleteWorkoutSession(user.id, sessionB.id);
  assert(deletedB === true, "deleteWorkoutSession succeeded for Session B");

  const novAfterB = await getCalendarMonthData(user.id, 2026, 10);
  assert(
    (novAfterB.sessionsByDate.get("2026-11-12") || []).length === 0,
    "Calendar list for 2026-11-12 is now empty"
  );
  assert(
    !novAfterB.daysWithCompletedWorkouts.has("2026-11-12"),
    "Calendar day completion marker cleared immediately after last workout deleted"
  );
  assert(
    novAfterB.monthStats.totalCompletedWorkouts === 0,
    "Month completed workout count updated to 0"
  );

  console.log("\n========================================================");
  console.log("✅ ALL CALENDAR SWIPE-TO-DELETE TESTS PASSED 100%!");
  console.log("========================================================\n");
}

runCalendarSwipeDeleteTests().catch((err) => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
