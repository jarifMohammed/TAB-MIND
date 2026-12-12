export const TABMIND_DB_NAME = 'tabmind_db';
export const TABMIND_DB_VERSION = 1;

export const STORE_WORKSPACE_STATE = 'workspace_state';
export const WORKSPACE_STATE_RECORD_KEY = 'current';

/**
 * Applies versioned IndexedDB schema migrations inside onupgradeneeded.
 */
export function runDatabaseMigrations(db: IDBDatabase, oldVersion: number): void {
  if (oldVersion < 1) {
    if (!db.objectStoreNames.contains(STORE_WORKSPACE_STATE)) {
      db.createObjectStore(STORE_WORKSPACE_STATE);
    }
  }
}
