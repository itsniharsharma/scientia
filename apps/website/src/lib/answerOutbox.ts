// Every answer and review mark the student makes goes through this outbox
// on its way to the server. It exists so that an answer can never be
// silently lost:
//
//  - Unsent changes are kept in localStorage until the server confirms
//    them, so a crash, a closed app, a reload or a sign-out keeps them, and
//    they are sent again when the exam is reopened.
//  - Sends go one at a time, in order, each carrying the latest state of
//    every changed question, so an older answer can never overwrite a newer one.
//  - Failures are told apart: "the server says this attempt is over" stops
//    sending at once (it used to be retried forever while the screen said
//    "retrying"); a network failure is retried with backoff; "signed out"
//    waits for the student to sign in again.
import type { SelectedAnswer } from '../types/attempt';

export interface QuestionState {
  answer: SelectedAnswer | null;
  marked: boolean;
}

export interface SaveItem {
  testQuestionId: string;
  selectedAnswerJson: SelectedAnswer | null;
  markedForReview: boolean;
}

/** What a failed send means. */
export type SendOutcome = 'ok' | 'closed' | 'auth' | 'retry';

export type OutboxStatus =
  | 'idle' // nothing sent yet
  | 'saving'
  | 'saved' // everything confirmed by the server
  | 'retrying' // network trouble; will retry
  | 'signed-out' // session ended; kept on this device
  | 'closed'; // the server will not take more answers for this attempt

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface AnswerOutbox {
  /** Records the student's latest state for a question and sends it. */
  put(questionId: string, state: QuestionState): void;
  /** Sends everything unsent. Resolves when that send (and earlier ones) finished. */
  flush(): Promise<SendOutcome>;
  /** Retry now instead of waiting for the backoff (e.g. the device came back online). */
  retryNow(): void;
  /** Changes not yet confirmed by the server. */
  unsaved(): ReadonlyMap<string, QuestionState>;
  status(): OutboxStatus;
  /** Stops timers. Unsent changes stay in storage. */
  dispose(): void;
  /** Forgets everything stored for this attempt (after it is submitted). */
  clear(): void;
}

export const answersStorageKey = (attemptId: string) => `exam_answers_${attemptId}`;

const BACKOFF_MS = [2_000, 4_000, 8_000, 15_000];

type Entry = QuestionState & { v: number };

export function loadUnsaved(storage: KeyValueStorage | null, attemptId: string): Map<string, Entry> {
  const map = new Map<string, Entry>();
  if (!storage) return map;
  try {
    const raw = storage.getItem(answersStorageKey(attemptId));
    if (!raw) return map;
    const parsed = JSON.parse(raw) as Record<string, Entry>;
    for (const [id, e] of Object.entries(parsed)) {
      if (e && typeof e === 'object' && typeof e.v === 'number') {
        map.set(id, { answer: e.answer ?? null, marked: !!e.marked, v: e.v });
      }
    }
  } catch {
    // Corrupt or unreadable storage: start clean rather than crash the exam.
  }
  return map;
}

export function createAnswerOutbox({
  attemptId,
  storage,
  send,
  classify,
  onStatus,
  schedule = (fn, ms) => {
    const t = setTimeout(fn, ms);
    return () => clearTimeout(t);
  },
}: {
  attemptId: string;
  storage: KeyValueStorage | null;
  send: (items: SaveItem[]) => Promise<void>;
  classify: (err: unknown) => Exclude<SendOutcome, 'ok'>;
  onStatus: (status: OutboxStatus, unsavedCount: number) => void;
  schedule?: (fn: () => void, ms: number) => () => void;
}): AnswerOutbox {
  const entries = loadUnsaved(storage, attemptId);
  let version = Math.max(0, ...[...entries.values()].map((e) => e.v));
  let status: OutboxStatus = 'idle';
  let failures = 0;
  let cancelRetry: (() => void) | null = null;
  let disposed = false;
  let chain: Promise<unknown> = Promise.resolve();

  const setStatus = (next: OutboxStatus) => {
    status = next;
    onStatus(status, entries.size);
  };

  const persist = () => {
    if (!storage) return;
    try {
      if (entries.size === 0) storage.removeItem(answersStorageKey(attemptId));
      else storage.setItem(answersStorageKey(attemptId), JSON.stringify(Object.fromEntries(entries)));
    } catch {
      // Storage full or blocked (private mode): keep going in memory.
    }
  };

  const scheduleRetry = () => {
    if (disposed || cancelRetry) return;
    const delay = BACKOFF_MS[Math.min(failures - 1, BACKOFF_MS.length - 1)];
    cancelRetry = schedule(() => {
      cancelRetry = null;
      void flush();
    }, delay);
  };

  async function drain(): Promise<SendOutcome> {
    for (;;) {
      if (status === 'closed') return 'closed';
      const batch = [...entries.entries()];
      if (batch.length === 0) {
        if (status !== 'idle' && status !== 'signed-out') setStatus('saved');
        return 'ok';
      }
      setStatus('saving');
      try {
        await send(
          batch.map(([id, e]) => ({ testQuestionId: id, selectedAnswerJson: e.answer, markedForReview: e.marked })),
        );
      } catch (err) {
        const outcome = classify(err);
        if (outcome === 'closed') {
          setStatus('closed');
          return 'closed';
        }
        if (outcome === 'auth') {
          setStatus('signed-out');
          return 'auth';
        }
        failures++;
        setStatus('retrying');
        scheduleRetry();
        return 'retry';
      }
      failures = 0;
      // Confirmed — unless the student changed that question again meanwhile.
      for (const [id, sent] of batch) {
        if (entries.get(id)?.v === sent.v) entries.delete(id);
      }
      persist();
    }
  }

  function flush(): Promise<SendOutcome> {
    if (cancelRetry) {
      cancelRetry();
      cancelRetry = null;
    }
    const run = chain.then(drain);
    chain = run.catch(() => undefined);
    return run;
  }

  return {
    put(questionId, state) {
      entries.set(questionId, { ...state, v: ++version });
      persist();
      if (status === 'closed') return;
      if (status === 'signed-out') {
        onStatus(status, entries.size);
        return;
      }
      void flush();
    },
    flush,
    retryNow() {
      if (status === 'closed') return;
      if (status === 'signed-out') status = 'retrying';
      void flush();
    },
    unsaved: () => new Map([...entries].map(([id, { answer, marked }]) => [id, { answer, marked }])),
    status: () => status,
    dispose() {
      disposed = true;
      cancelRetry?.();
      cancelRetry = null;
    },
    clear() {
      entries.clear();
      persist();
    },
  };
}

/** Maps an API error from a save to what the outbox should do. */
export function classifySaveError(err: unknown): Exclude<SendOutcome, 'ok'> {
  const response = (err as { response?: { status?: number; data?: { code?: string } } } | null)?.response;
  if (!response) return 'retry'; // offline, timeout, connection dropped
  const code = response.data?.code;
  if (code === 'ATTEMPT_CLOSED' || code === 'TIME_UP') return 'closed';
  if (response.status === 401) return 'auth';
  if (response.status === 403 || response.status === 404) return 'closed';
  return 'retry';
}
