// The one place that decides when a student's time is up. Every check —
// saving, submitting, expiring, the review lock, the student's timer — goes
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

/**
 * End of the test for the class, and so every on-time student's deadline:
 * scheduledAt + duration. Answers and solutions open at this moment too.
 */
export function testEndsAt(test: TestWindow): Date {
  return new Date(test.scheduledAt.getTime() + test.durationMinutes * 60_000);
}

export interface AttemptTiming {
  startedAt: Date;
  /** Started after the test ended (the student missed it). */
  isLate: boolean;
}

/**
 * When this attempt's time runs out. On time: the end of the test, whenever
 * the student started. Late (the test was already over): the full duration
 * from the student's own start.
 */
export function attemptDeadline(attempt: AttemptTiming, test: TestWindow): Date {
  if (!attempt.isLate) return testEndsAt(test);
  return new Date(attempt.startedAt.getTime() + test.durationMinutes * 60_000);
}

/** Past the deadline, including the in-flight grace: nothing more can be accepted. */
export function isPastGrace(deadline: Date, now = Date.now()): boolean {
  return now >= deadline.getTime() + DEADLINE_GRACE_MS;
}
