// A value kept on this device in Obsidian's local storage (not synchronised, not in data.json). Both calls must not throw.
import type { App } from "obsidian";

export interface LocalStore {
  load(): unknown;
  save(value: unknown): void;
}

/** A store whose writes can be followed: `version` counts them, `subscribe` calls back after each one (what a drawn page needs to notice a change it did not cause). */
export interface WatchedStore extends LocalStore {
  version(): number;
  subscribe(fn: () => void): () => void;
}

export function watched(store: LocalStore): WatchedStore {
  let version = 0;
  const listeners = new Set<() => void>();
  return {
    load: () => store.load(),
    save: (value) => {
      store.save(value);
      version++;
      // A listener that throws must not stop the others or the caller's save.
      for (const fn of [...listeners]) {
        try {
          fn();
        } catch (e) {
          console.error("Better Cooking: a listener of a local store", e);
        }
      }
    },
    version: () => version,
    subscribe: (fn) => {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
  };
}

export function localStore(app: App, key: string): LocalStore {
  return {
    load: () => app.loadLocalStorage(key) as unknown,
    save: (value) => app.saveLocalStorage(key, value),
  };
}
