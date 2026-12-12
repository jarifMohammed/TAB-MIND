import { runDatabaseMigrations, TABMIND_DB_NAME, TABMIND_DB_VERSION } from './migrations.js';

export function isIndexedDbAvailable(): boolean {
  return typeof globalThis.indexedDB !== 'undefined';
}

export function openTabMindDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('IndexedDB is unavailable in this environment'));
      return;
    }

    const request = globalThis.indexedDB.open(TABMIND_DB_NAME, TABMIND_DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = request.result;
      runDatabaseMigrations(db, event.oldVersion);
    };

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onerror = () => {
      reject(request.error ?? new Error('Failed to open IndexedDB database'));
    };
  });
}

export async function readFromObjectStore(storeName: string, key: IDBValidKey): Promise<unknown> {
  const db = await openTabMindDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => {
        resolve(req.result);
      };
      req.onerror = () => {
        reject(req.error ?? new Error('IndexedDB read failed'));
      };
    });
  } finally {
    db.close();
  }
}

export async function writeToObjectStore(
  storeName: string,
  key: IDBValidKey,
  value: unknown,
): Promise<void> {
  const db = await openTabMindDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.put(value, key);
      tx.oncomplete = () => {
        resolve();
      };
      tx.onerror = () => {
        reject(tx.error ?? new Error('IndexedDB write failed'));
      };
    });
  } finally {
    db.close();
  }
}

export async function deleteFromObjectStore(storeName: string, key: IDBValidKey): Promise<void> {
  const db = await openTabMindDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.delete(key);
      tx.oncomplete = () => {
        resolve();
      };
      tx.onerror = () => {
        reject(tx.error ?? new Error('IndexedDB delete failed'));
      };
    });
  } finally {
    db.close();
  }
}
