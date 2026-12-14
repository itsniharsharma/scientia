// The exam timer must not trust the device clock: a phone that is 5 minutes
// fast used to auto-submit 5 minutes early, and one that is slow let the
// student keep answering after the server had closed the test.
//
// Every attempt response carries the server's time. Assuming the reply took
// about as long to come back as the request took to go out, the server's
// clock "now" is serverNow + half the round trip; the difference to the
// device clock is the offset applied from then on.
//
// Remaining time is always computed from a clock, never by counting ticks:
// phones pause or throttle timers when the screen locks or the app is in the
// background, and a tick counter then shows minutes the student doesn't have.

export interface ServerClock {
  /** Best estimate of the server's current time, in ms. */
  now(): number;
  /** Device clock minus server clock, in ms (positive = device is fast). */
  readonly skewMs: number;
}

export function createServerClock(
  serverNowIso: string,
  requestSentAt: number,
  responseReceivedAt: number,
  deviceNow: () => number = Date.now,
): ServerClock {
  const server = Date.parse(serverNowIso);
  if (!Number.isFinite(server)) {
    return { now: deviceNow, skewMs: 0 };
  }
  const roundTrip = Math.max(0, responseReceivedAt - requestSentAt);
  const offset = server + roundTrip / 2 - responseReceivedAt;
  return {
    now: () => deviceNow() + offset,
    skewMs: -offset,
  };
}

/** Whole seconds left until `deadlineIso` on the given clock (never negative). */
export function secondsLeft(deadlineIso: string, clock: Pick<ServerClock, 'now'>): number {
  const end = Date.parse(deadlineIso);
  if (!Number.isFinite(end)) return 0;
  return Math.max(0, Math.ceil((end - clock.now()) / 1000));
}
