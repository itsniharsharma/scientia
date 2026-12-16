// Photos collected in /test mode, waiting for their answers.
//
// Not kept in the session on purpose. An album of 10 photos arrives as 10
// separate updates that can be handled at the same time, and every update
// loads the session, changes it and writes it back: the last write would win
// and drop the other photos. A Redis list takes each photo atomically.
//
// Keyed by test, so photos never carry over to another test.
import { redis } from '../../lib/redis';

export interface StoredPhoto {
  /** Telegram message id: photos are put in the order they were sent. */
  messageId: number;
  fileId: string;
  fileUniqueId: string;
}

const TTL_SECONDS = 2 * 60 * 60;
const key = (userId: string, testId: string) => `tg:tq:photos:${userId}:${testId}`;

// In-memory fallback when Redis is not configured (dev / tests).
const devStore = new Map<string, StoredPhoto[]>();

/** Adds a photo; returns how many are stored now (duplicates included). */
export async function pushPhoto(userId: string, testId: string, photo: StoredPhoto): Promise<number> {
  const k = key(userId, testId);
  if (!redis) {
    const list = devStore.get(k) ?? [];
    list.push(photo);
    devStore.set(k, list);
    return list.length;
  }
  const length = await redis.rpush(k, JSON.stringify(photo));
  await redis.expire(k, TTL_SECONDS);
  return length;
}

/** Raw count, for telling whether another photo arrived since. */
export async function countPhotos(userId: string, testId: string): Promise<number> {
  const k = key(userId, testId);
  if (!redis) return devStore.get(k)?.length ?? 0;
  return redis.llen(k);
}

/**
 * The photos in the order they were sent, each image once: Telegram may
 * deliver an update twice, and the same picture twice is never two questions.
 */
export async function listPhotos(userId: string, testId: string): Promise<StoredPhoto[]> {
  const k = key(userId, testId);
  const raw: unknown[] = redis ? await redis.lrange(k, 0, -1) : (devStore.get(k) ?? []);
  // Upstash parses JSON values itself; accept both forms.
  const photos = raw.map((v) => (typeof v === 'string' ? JSON.parse(v) : v) as StoredPhoto);
  const seen = new Set<string>();
  return photos
    .sort((a, b) => a.messageId - b.messageId)
    .filter((p) => !seen.has(p.fileUniqueId) && seen.add(p.fileUniqueId));
}

export async function clearPhotos(userId: string, testId: string): Promise<void> {
  const k = key(userId, testId);
  if (!redis) {
    devStore.delete(k);
    return;
  }
  await redis.del(k);
}

// One notice per album, not one per photo: the first update of the burst
// claims it, the rest stay quiet.
const devNotices = new Map<string, number>();

export async function claimNotice(userId: string, kind: string, seconds = 10): Promise<boolean> {
  const k = `tg:tq:notice:${userId}:${kind}`;
  if (!redis) {
    const until = devNotices.get(k) ?? 0;
    if (until > Date.now()) return false;
    devNotices.set(k, Date.now() + seconds * 1000);
    return true;
  }
  return (await redis.set(k, '1', { nx: true, ex: seconds })) === 'OK';
}
