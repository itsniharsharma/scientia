// The one place that decides when a student's time is up. Every check —
// saving, submitting, expiring, reopening, the student's timer — goes
// through here, so they can never disagree.

/**
 * Answers that were made before the deadline but still in flight when it
 * passed (slow mobile network, the bell-time rush) are accepted this long
 * after it. The exam screen locks at the deadline itself, so this only ever
 * admits answers the student gave in time.
 */
export const DEADLINE_GRACE_MS = 30_000;

export interface TestWindow {
  scheduledAt: Date;
  durationMinutes: number;
}

/** End of the test for everyone: scheduledAt + duration. */
export function testEndsAt(test: TestWindow): Date {
  return new Date(test.scheduledAt.getTime() + test.durationMinutes * 60_000);
}

/** This student's deadline: the test's end, unless a teacher gave extra time. */
export function attemptDeadline(attempt: { deadlineOverride: Date | null }, test: TestWindow): Date {
  return attempt.deadlineOverride ?? testEndsAt(test);
}

/** Past the deadline, including the in-flight grace: nothing more can be accepted. */
export function isPastGrace(deadline: Date, now = Date.now()): boolean {
  return now >= deadline.getTime() + DEADLINE_GRACE_MS;
}

/**
 * Answers and solutions open only when nobody can still be writing the test:
 * after its end AND after every extension granted on it.
 */
export function reviewOpensAt(test: TestWindow, latestOverride: Date | null): Date {
  const end = testEndsAt(test);
  return latestOverride && latestOverride > end ? latestOverride : end;
}
