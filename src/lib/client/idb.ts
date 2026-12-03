"use client";

// A very small IndexedDB helper: one database per purpose, one object store
// per database, records keyed by "id" (or by an explicit key).

const opened = new Map<string, Promise<IDBDatabase>>();

function open(name: string): Promise<IDBDatabase> {
  let p = opened.get(name);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains("rows")) req.result.createObjectStore("rows");
      };
      req.onsuccess = () => {
        const db = req.result;
        // Another tab (or a sign-out) deleting this database closes our handle.
        db.onversionchange = () => {
          db.close();
          opened.delete(name);
        };
        resolve(db);
      };
      req.onerror = () => {
        opened.delete(name);
        reject(req.error);
      };
      req.onblocked = () => reject(new Error("Storage is busy in another tab."));
    });
    opened.set(name, p);
  }
  return p;
}

function tx<T>(name: string, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return open(name).then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const t = db.transaction("rows", mode);
        const req = run(t.objectStore("rows"));
        t.oncomplete = () => resolve(req ? (req.result as T) : undefined);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error ?? new Error("Storage write was cancelled."));
      }),
  );
}

export const idbGet = <T>(db: string, key: string) => tx<T>(db, "readonly", (s) => s.get(key) as IDBRequest<T>);
export const idbPut = (db: string, key: string, value: unknown) => tx(db, "readwrite", (s) => s.put(value, key)).then(() => undefined);
export const idbDelete = (db: string, key: string) => tx(db, "readwrite", (s) => s.delete(key)).then(() => undefined);
export const idbAll = <T>(db: string) => tx<T[]>(db, "readonly", (s) => s.getAll() as IDBRequest<T[]>).then((r) => r ?? []);

/** Forget the open handle (call before deleting the database). */
export function idbForget(name: string) {
  void opened.get(name)?.then((db) => db.close()).catch(() => undefined);
  opened.delete(name);
}

export const storageAvailable = () => typeof indexedDB !== "undefined";
