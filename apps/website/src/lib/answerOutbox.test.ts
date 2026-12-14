import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createAnswerOutbox,
  classifySaveError,
  answersStorageKey,
  type SaveItem,
  type SendOutcome,
  type OutboxStatus,
} from './answerOutbox.ts';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    map,
  };
}

const A = { type: 'choice' as const, optionIds: ['a'] };
const B = { type: 'choice' as const, optionIds: ['b'] };

function harness(opts: { fail?: (items: SaveItem[]) => unknown; storage?: ReturnType<typeof memoryStorage> } = {}) {
  const storage = opts.storage ?? memoryStorage();
  const sent: SaveItem[][] = [];
  const statuses: OutboxStatus[] = [];
  const timers: (() => void)[] = [];
  let failWith = opts.fail;
  const outbox = createAnswerOutbox({
    attemptId: 'att',
    storage,
    send: async (items) => {
      sent.push(items);
      const err = failWith?.(items);
      if (err) throw err;
    },
    classify: classifySaveError,
    onStatus: (s) => statuses.push(s),
    schedule: (fn) => {
      timers.push(fn);
      return () => {};
    },
  });
  return {
    outbox,
    storage,
    sent,
    statuses,
    timers,
    setFail: (f?: (items: SaveItem[]) => unknown) => (failWith = f),
  };
}

const offline = () => new Error('Network Error'); // no response
const http = (status: number, code?: string) => Object.assign(new Error('x'), { response: { status, data: { code } } });

test('an answer is sent and, once confirmed, forgotten locally', async () => {
  const h = harness();
  h.outbox.put('q1', { answer: A, marked: false });
  assert.equal(await h.outbox.flush(), 'ok');
  assert.deepEqual(h.sent[0], [{ testQuestionId: 'q1', selectedAnswerJson: A, markedForReview: false }]);
  assert.equal(h.outbox.unsaved().size, 0);
  assert.equal(h.storage.map.has(answersStorageKey('att')), false);
  assert.equal(h.outbox.status(), 'saved');
});

test('offline: the answer stays on the device, is retried, and sent when back', async () => {
  const h = harness({ fail: offline });
  h.outbox.put('q1', { answer: A, marked: true });
  assert.equal(await h.outbox.flush(), 'retry');
  assert.equal(h.outbox.status(), 'retrying');
  assert.equal(h.outbox.unsaved().size, 1);
  assert.ok(h.storage.map.get(answersStorageKey('att'))!.includes('"marked":true'));
  assert.ok(h.timers.length >= 1, 'a retry is scheduled');

  h.setFail(undefined);
  h.timers[0]();
  await h.outbox.flush();
  assert.equal(h.outbox.unsaved().size, 0);
  assert.equal(h.outbox.status(), 'saved');
});

test('unsent answers survive a reload / crash and are sent by the next page', async () => {
  const storage = memoryStorage();
  const first = harness({ fail: offline, storage });
  first.outbox.put('q1', { answer: A, marked: false });
  first.outbox.put('q2', { answer: B, marked: true });
  await first.outbox.flush();
  first.outbox.dispose();

  const second = harness({ storage });
  assert.equal(second.outbox.unsaved().size, 2);
  await second.outbox.flush();
  const last = second.sent.at(-1)!;
  assert.deepEqual(last.map((i) => i.testQuestionId).sort(), ['q1', 'q2']);
  assert.equal(second.outbox.unsaved().size, 0);
});

test('a change made while a save is in flight is not lost or overwritten', async () => {
  let release!: () => void;
  const storage = memoryStorage();
  const sent: SaveItem[][] = [];
  const outbox = createAnswerOutbox({
    attemptId: 'att',
    storage,
    send: (items) => {
      sent.push(items);
      return sent.length === 1 ? new Promise<void>((r) => (release = r)) : Promise.resolve();
    },
    classify: classifySaveError,
    onStatus: () => {},
  });
  outbox.put('q1', { answer: A, marked: false });
  await Promise.resolve();
  outbox.put('q1', { answer: B, marked: false }); // changed mind while A is in flight
  release();
  await outbox.flush();
  assert.deepEqual(sent.at(-1), [{ testQuestionId: 'q1', selectedAnswerJson: B, markedForReview: false }]);
  assert.equal(outbox.unsaved().size, 0);
});

test('"time is up" from the server stops sending at once instead of retrying forever', async () => {
  const h = harness({ fail: () => http(422, 'TIME_UP') });
  h.outbox.put('q1', { answer: A, marked: false });
  assert.equal(await h.outbox.flush(), 'closed');
  assert.equal(h.outbox.status(), 'closed');
  assert.equal(h.timers.length, 0, 'no retry scheduled');
  h.outbox.put('q2', { answer: B, marked: false });
  await h.outbox.flush();
  assert.equal(h.sent.length, 1, 'nothing more is sent');
});

test('signed out: answers are kept, and sent after signing back in', async () => {
  const h = harness({ fail: () => http(401) });
  h.outbox.put('q1', { answer: A, marked: false });
  assert.equal(await h.outbox.flush(), 'auth');
  assert.equal(h.outbox.status(), 'signed-out');
  assert.equal(h.outbox.unsaved().size, 1);
  h.setFail(undefined);
  h.outbox.retryNow();
  await h.outbox.flush();
  assert.equal(h.outbox.unsaved().size, 0);
});

test('save errors are told apart', () => {
  const cases: [unknown, Exclude<SendOutcome, 'ok'>][] = [
    [offline(), 'retry'],
    [http(503), 'retry'],
    [http(500), 'retry'],
    [http(429), 'retry'],
    [http(422, 'TIME_UP'), 'closed'],
    [http(422, 'ATTEMPT_CLOSED'), 'closed'],
    [http(403), 'closed'],
    [http(401), 'auth'],
  ];
  for (const [err, want] of cases) assert.equal(classifySaveError(err), want);
});

test('blocked or full storage never breaks saving', async () => {
  const broken = {
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
    removeItem: () => {
      throw new Error('SecurityError');
    },
  };
  const sent: SaveItem[][] = [];
  const outbox = createAnswerOutbox({
    attemptId: 'att',
    storage: broken,
    send: async (items) => void sent.push(items),
    classify: classifySaveError,
    onStatus: () => {},
  });
  outbox.put('q1', { answer: A, marked: false });
  assert.equal(await outbox.flush(), 'ok');
  assert.equal(sent.length, 1);
});
