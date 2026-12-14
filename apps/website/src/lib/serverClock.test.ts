import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServerClock, secondsLeft } from './serverClock.ts';

test('a device clock 5 minutes fast is corrected', () => {
  let device = 1_000_000 + 300_000; // device is 5 min ahead of the server
  const serverAtReply = new Date(1_000_000).toISOString();
  const clock = createServerClock(serverAtReply, device - 200, device, () => device);
  // Server time ≈ serverNow + half the 200 ms round trip.
  assert.equal(clock.now(), 1_000_100);
  assert.equal(clock.skewMs, 299_900);
  device += 60_000;
  assert.equal(clock.now(), 1_060_100);
});

test('a device clock 5 minutes slow is corrected', () => {
  const device = 1_000_000 - 300_000;
  const clock = createServerClock(new Date(1_000_000).toISOString(), device, device, () => device);
  assert.equal(clock.now(), 1_000_000);
});

test('time left comes from the clock, not from counting ticks', () => {
  let device = 0;
  const clock = createServerClock(new Date(0).toISOString(), 0, 0, () => device);
  const deadline = new Date(600_000).toISOString(); // 10 minutes
  assert.equal(secondsLeft(deadline, clock), 600);
  device = 420_000; // phone locked for 7 minutes, no ticks ran
  assert.equal(secondsLeft(deadline, clock), 180);
  device = 700_000;
  assert.equal(secondsLeft(deadline, clock), 0);
});

test('partial seconds round up, so 0 means the time is really over', () => {
  const clock = { now: () => 9_500 };
  assert.equal(secondsLeft(new Date(10_000).toISOString(), clock), 1);
  assert.equal(secondsLeft(new Date(9_500).toISOString(), clock), 0);
});

test('an unreadable server time falls back to the device clock', () => {
  const clock = createServerClock('nonsense', 0, 0, () => 42);
  assert.equal(clock.now(), 42);
});
