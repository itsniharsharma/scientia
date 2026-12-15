import { lazy, type ComponentType } from 'react';

// Every deploy renames the page files (app-1a2b.js → app-9f8e.js) and the old
// ones are gone. A tab opened before the deploy still asks for the old names, so
// opening a page it hasn't loaded yet fails. Reloading fetches the new
// index.html, which points at the new files. The timestamp stops a reload loop
// when a file is broken for another reason: then the error is shown instead.
const RELOADED_AT = 'scientia:new-version-reload-at';

function reloadForNewVersion(): boolean {
  if (!navigator.onLine) return false; // offline: a reload would not help
  try {
    const last = Number(sessionStorage.getItem(RELOADED_AT) ?? 0);
    if (Date.now() - last < 10_000) return false;
    sessionStorage.setItem(RELOADED_AT, String(Date.now()));
  } catch {
    return false; // storage blocked: don't risk a loop
  }
  window.location.reload();
  return true;
}

/** Runs `load`; if it fails, reloads once onto the new version, else passes the error on. */
export function loadOrReload<T>(load: () => Promise<T>): Promise<T> {
  return load().catch((err: unknown) => {
    // While the page reloads, keep showing the loading state rather than an error.
    if (reloadForNewVersion()) return new Promise<never>(() => {});
    throw err;
  });
}

/** React.lazy that reloads once onto the new version when a page file is missing after a deploy. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyPage<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(() => loadOrReload(load));
}
