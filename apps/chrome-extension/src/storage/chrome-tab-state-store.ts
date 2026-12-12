import {
  createEmptyTabStateSnapshot,
  type CoreLogger,
  type TabStateSnapshot,
  type TabStateStore,
  type TrackedTabRecord,
} from '@tabmind/core';

export const TAB_STATE_STORAGE_KEY = 'tabmind:phase1:tabState';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidTrackedTabRecord(value: unknown): value is TrackedTabRecord {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === 'number' &&
    typeof value.windowId === 'number' &&
    typeof value.url === 'string' &&
    typeof value.title === 'string' &&
    typeof value.domain === 'string' &&
    typeof value.pinned === 'boolean' &&
    typeof value.active === 'boolean' &&
    typeof value.restricted === 'boolean' &&
    typeof value.updatedAt === 'number' &&
    (value.existingGroupId === undefined || typeof value.existingGroupId === 'number') &&
    (value.loadComplete === undefined || typeof value.loadComplete === 'boolean')
  );
}

function validateSnapshot(raw: unknown): TabStateSnapshot | null {
  if (!isRecord(raw) || raw.schemaVersion !== 1 || !isRecord(raw.tabs)) {
    return null;
  }

  const validatedTabs: Record<number, TrackedTabRecord> = {};
  for (const [key, entry] of Object.entries(raw.tabs)) {
    if (isValidTrackedTabRecord(entry)) {
      validatedTabs[Number(key)] = entry;
    }
  }

  const lastFocusedWindowId =
    raw.lastFocusedWindowId === null || typeof raw.lastFocusedWindowId === 'number'
      ? raw.lastFocusedWindowId
      : null;

  const lastInitializedAt =
    raw.lastInitializedAt === null || typeof raw.lastInitializedAt === 'number'
      ? raw.lastInitializedAt
      : null;

  return {
    schemaVersion: 1,
    tabs: validatedTabs,
    lastFocusedWindowId,
    lastInitializedAt,
  };
}

/**
 * Persists Phase 1 tracked tab snapshots in chrome.storage.local so service worker
 * restarts do not lose tracked tab state. Validates all data read from storage.
 */
export class ChromeTabStateStore implements TabStateStore {
  constructor(private readonly logger: CoreLogger) {}

  async loadSnapshot(): Promise<TabStateSnapshot> {
    try {
      const result: Record<string, unknown> = await chrome.storage.local.get(TAB_STATE_STORAGE_KEY);
      const raw = result[TAB_STATE_STORAGE_KEY];
      if (raw === undefined) {
        return createEmptyTabStateSnapshot();
      }

      const validated = validateSnapshot(raw);
      if (!validated) {
        this.logger.warn('Invalid stored tab snapshot detected; resetting to empty snapshot.');
        return createEmptyTabStateSnapshot();
      }

      return validated;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown storage read error';
      this.logger.error(`Failed to load tab snapshot: ${message}`);
      return createEmptyTabStateSnapshot();
    }
  }

  async saveSnapshot(snapshot: TabStateSnapshot): Promise<void> {
    await chrome.storage.local.set({
      [TAB_STATE_STORAGE_KEY]: snapshot,
    });
  }
}
