import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadOrReload } from './lazy-page.ts';

let reloads = 0;
let online = true;
const store = new Map<string, string>();

beforeEach(() => {
  reloads = 0;
  online = true;
  store.clear();
  Object.defineProperty(globalThis, 'navigator', { value: { get onLine() { return online; } }, configurable: true });
  Object.defineProperty(globalThis, 'sessionStorage', {
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
    configurable: true,
  });
  Object.defineProperty(globalThis, 'window', { value: { location: { reload: () => void reloads++ } }, configurable: true });
});

const missingFile = () => Promise.reject(new TypeError("'text/html' is not a valid JavaScript MIME type."));
const settled = (p: Promise<unknown>) =>
  Promise.race([p.then(() => 'resolved', () => 'rejected'), new Promise((r) => setTimeout(() => r('pending'), 20))]);

test('a page that loads is returned as is, with no reload', async () => {
  assert.equal(await loadOrReload(() => Promise.resolve('page')), 'page');
  assert.equal(reloads, 0);
});

test('a missing page file after a deploy reloads once and keeps loading', async () => {
  assert.equal(await settled(loadOrReload(missingFile)), 'pending');
  assert.equal(reloads, 1);
});

test('failing again right after that reload shows the error instead of looping', async () => {
  await settled(loadOrReload(missingFile));
  await assert.rejects(loadOrReload(missingFile), /MIME type/);
  assert.equal(reloads, 1);
});

test('offline: no reload, the error is shown', async () => {
  online = false;
  await assert.rejects(loadOrReload(missingFile), /MIME type/);
  assert.equal(reloads, 0);
});

test('reloads again for a later deploy, once 10 seconds have passed', async () => {
  store.set('scientia:new-version-reload-at', String(Date.now() - 11_000));
  assert.equal(await settled(loadOrReload(missingFile)), 'pending');
  assert.equal(reloads, 1);
});
