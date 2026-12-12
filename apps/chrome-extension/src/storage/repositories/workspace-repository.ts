import {
  createEmptyWorkspaceState,
  type CachedClassificationEntry,
  type CoreLogger,
  type PersistedWorkspaceState,
  type TabAssignment,
  type Workspace,
  type WorkspaceGroupBinding,
  type WorkspaceStateStore,
} from '@tabmind/core';
import {
  deleteFromObjectStore,
  isIndexedDbAvailable,
  readFromObjectStore,
  writeToObjectStore,
} from '../database.js';
import { STORE_WORKSPACE_STATE, WORKSPACE_STATE_RECORD_KEY } from '../migrations.js';

export const WORKSPACE_FALLBACK_STORAGE_KEY = 'tabmind:workspaceState:fallback';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'number');
}

function isValidWorkspace(value: unknown): value is Workspace {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.category === 'string' &&
    isNumberArray(value.tabIds) &&
    typeof value.createdAt === 'number' &&
    typeof value.updatedAt === 'number' &&
    typeof value.manuallyManaged === 'boolean' &&
    (value.keywords === undefined || isStringArray(value.keywords)) &&
    (value.domains === undefined || isStringArray(value.domains))
  );
}

function isValidAssignment(value: unknown): value is TabAssignment {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.tabId === 'number' &&
    typeof value.workspaceId === 'string' &&
    typeof value.category === 'string' &&
    typeof value.confidence === 'number' &&
    (value.source === 'auto' || value.source === 'manual') &&
    typeof value.assignedAt === 'number' &&
    typeof value.updatedAt === 'number'
  );
}

function isValidBinding(value: unknown): value is WorkspaceGroupBinding {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.workspaceId === 'string' &&
    typeof value.windowId === 'number' &&
    typeof value.chromeGroupId === 'number' &&
    typeof value.title === 'string' &&
    typeof value.color === 'string' &&
    typeof value.updatedAt === 'number'
  );
}

function isValidCacheEntry(value: unknown): value is CachedClassificationEntry {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.key === 'string' &&
    typeof value.category === 'string' &&
    typeof value.confidence === 'number' &&
    typeof value.updatedAt === 'number'
  );
}

export function validateWorkspaceState(raw: unknown): PersistedWorkspaceState | null {
  if (!isRecord(raw) || raw.schemaVersion !== 1) {
    return null;
  }

  const state = createEmptyWorkspaceState(typeof raw.updatedAt === 'number' ? raw.updatedAt : 0);
  state.classifierVersion = typeof raw.classifierVersion === 'number' ? raw.classifierVersion : 1;

  if (isRecord(raw.workspaces)) {
    for (const [id, entry] of Object.entries(raw.workspaces)) {
      if (isValidWorkspace(entry)) {
        state.workspaces[id] = entry;
      }
    }
  }

  if (isRecord(raw.assignments)) {
    for (const [idStr, entry] of Object.entries(raw.assignments)) {
      if (isValidAssignment(entry) && state.workspaces[entry.workspaceId]) {
        state.assignments[Number(idStr)] = entry;
      }
    }
  }

  if (Array.isArray(raw.groupBindings)) {
    for (const entry of raw.groupBindings) {
      if (isValidBinding(entry) && state.workspaces[entry.workspaceId]) {
        state.groupBindings.push(entry);
      }
    }
  }

  if (isRecord(raw.classificationCache)) {
    for (const [key, entry] of Object.entries(raw.classificationCache)) {
      if (isValidCacheEntry(entry)) {
        state.classificationCache[key] = entry;
      }
    }
  }

  if (isRecord(raw.userUngroupedUrls)) {
    const restored: Record<number, string> = {};
    for (const [tabIdStr, url] of Object.entries(raw.userUngroupedUrls)) {
      const tabId = Number(tabIdStr);
      if (Number.isInteger(tabId) && tabId >= 0 && typeof url === 'string' && url.length > 0) {
        restored[tabId] = url;
      }
    }
    state.userUngroupedUrls = restored;
  }

  return state;
}

/**
 * Persists structured workspace definitions, group bindings, manual overrides,
 * and classification cache in IndexedDB with schema validation and a safe
 * chrome.storage.local fallback when IndexedDB is unavailable.
 */
export class IndexedDbWorkspaceStateStore implements WorkspaceStateStore {
  constructor(private readonly logger: CoreLogger) {}

  async loadState(): Promise<PersistedWorkspaceState> {
    try {
      const raw = isIndexedDbAvailable()
        ? await readFromObjectStore(STORE_WORKSPACE_STATE, WORKSPACE_STATE_RECORD_KEY)
        : await this.readFallback();

      if (raw === undefined || raw === null) {
        return createEmptyWorkspaceState();
      }

      const validated = validateWorkspaceState(raw);
      if (!validated) {
        this.logger.warn('Invalid workspace state in storage; resetting safely.');
        return createEmptyWorkspaceState();
      }

      return validated;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown workspace storage read error';
      this.logger.error(`Failed to load workspace state: ${msg}`);
      return createEmptyWorkspaceState();
    }
  }

  async saveState(state: PersistedWorkspaceState): Promise<void> {
    if (isIndexedDbAvailable()) {
      await writeToObjectStore(STORE_WORKSPACE_STATE, WORKSPACE_STATE_RECORD_KEY, state);
      return;
    }
    await chrome.storage.local.set({ [WORKSPACE_FALLBACK_STORAGE_KEY]: state });
  }

  async clearState(): Promise<void> {
    if (isIndexedDbAvailable()) {
      await deleteFromObjectStore(STORE_WORKSPACE_STATE, WORKSPACE_STATE_RECORD_KEY);
      return;
    }
    await chrome.storage.local.remove(WORKSPACE_FALLBACK_STORAGE_KEY);
  }

  private async readFallback(): Promise<unknown> {
    const result: Record<string, unknown> = await chrome.storage.local.get(
      WORKSPACE_FALLBACK_STORAGE_KEY,
    );
    return result[WORKSPACE_FALLBACK_STORAGE_KEY];
  }
}
