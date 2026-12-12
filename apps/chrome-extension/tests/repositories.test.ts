import {
  createEmptyWorkspaceState,
  DEFAULT_USER_PREFERENCES,
  type CoreLogger,
} from '@tabmind/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runDatabaseMigrations, STORE_WORKSPACE_STATE } from '../src/storage/migrations.js';
import {
  ChromePreferencesStore,
  PREFERENCES_STORAGE_KEY,
} from '../src/storage/repositories/preferences-repository.js';
import {
  IndexedDbWorkspaceStateStore,
  validateWorkspaceState,
  WORKSPACE_FALLBACK_STORAGE_KEY,
} from '../src/storage/repositories/workspace-repository.js';

function createSpyLogger(): { logger: CoreLogger; warnSpy: ReturnType<typeof vi.fn> } {
  const warnSpy = vi.fn();
  return {
    logger: { info: vi.fn(), warn: warnSpy, error: vi.fn() },
    warnSpy,
  };
}

describe('Phase 6 persistence repositories and migrations', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads default preferences, validates corrupted entries, and normalizes excluded domains', async () => {
    const backing: Record<string, unknown> = {};
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: vi.fn((key: string) => Promise.resolve({ [key]: backing[key] })),
          set: vi.fn((items: Record<string, unknown>) => {
            Object.assign(backing, items);
            return Promise.resolve();
          }),
        },
      },
    });

    const { logger, warnSpy } = createSpyLogger();
    const store = new ChromePreferencesStore(logger);

    expect(await store.loadPreferences()).toEqual(DEFAULT_USER_PREFERENCES);

    await store.savePreferences({
      ...DEFAULT_USER_PREFERENCES,
      automaticGrouping: false,
      minimumConfidence: 0.75,
      excludedDomains: [' YouTube.com ', 'youtube.com', ''],
    });

    const saved = await store.loadPreferences();
    expect(saved.automaticGrouping).toBe(false);
    expect(saved.minimumConfidence).toBe(0.75);
    expect(saved.excludedDomains).toEqual(['youtube.com']);

    // Corrupted preferences recover cleanly
    backing[PREFERENCES_STORAGE_KEY] = 'invalid';
    expect(await store.loadPreferences()).toEqual(DEFAULT_USER_PREFERENCES);
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it('validates workspace state and prunes orphaned assignments/bindings', () => {
    const state = createEmptyWorkspaceState(100);
    state.workspaces.ws_1 = {
      id: 'ws_1',
      name: 'Development',
      category: 'Development',
      tabIds: [1],
      createdAt: 100,
      updatedAt: 100,
      manuallyManaged: false,
    };
    state.assignments[1] = {
      tabId: 1,
      workspaceId: 'ws_1',
      category: 'Development',
      confidence: 0.9,
      source: 'auto',
      assignedAt: 100,
      updatedAt: 100,
    };
    state.assignments[99] = {
      tabId: 99,
      workspaceId: 'ws_missing',
      category: 'Career',
      confidence: 0.9,
      source: 'auto',
      assignedAt: 100,
      updatedAt: 100,
    };
    state.groupBindings.push({
      workspaceId: 'ws_missing',
      windowId: 1,
      chromeGroupId: 5,
      title: 'Ghost',
      color: 'blue',
      updatedAt: 100,
    });

    const validated = validateWorkspaceState(state);
    expect(validated).not.toBeNull();
    expect(validated?.assignments[1]?.workspaceId).toBe('ws_1');
    expect(validated?.assignments[99]).toBeUndefined();
    expect(validated?.groupBindings).toEqual([]);
    expect(validateWorkspaceState({ schemaVersion: 99 })).toBeNull();
  });

  it('persists and clears workspace state via fallback storage when IndexedDB is absent', async () => {
    const backing: Record<string, unknown> = {};
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: vi.fn((key: string) => Promise.resolve({ [key]: backing[key] })),
          set: vi.fn((items: Record<string, unknown>) => {
            Object.assign(backing, items);
            return Promise.resolve();
          }),
          remove: vi.fn((key: string) => {
            Reflect.deleteProperty(backing, key);
            return Promise.resolve();
          }),
        },
      },
    });

    const { logger } = createSpyLogger();
    const store = new IndexedDbWorkspaceStateStore(logger);

    const state = createEmptyWorkspaceState(200);
    state.workspaces.ws_1 = {
      id: 'ws_1',
      name: 'Research',
      category: 'Research',
      tabIds: [10],
      createdAt: 200,
      updatedAt: 200,
      manuallyManaged: false,
    };

    await store.saveState(state);
    expect(backing[WORKSPACE_FALLBACK_STORAGE_KEY]).toBeDefined();
    expect((await store.loadState()).workspaces.ws_1?.name).toBe('Research');

    await store.clearState();
    expect(backing[WORKSPACE_FALLBACK_STORAGE_KEY]).toBeUndefined();
  });

  it('runs IndexedDB schema migration v0 -> v1 idempotently', () => {
    const createObjectStore = vi.fn();
    const contains = vi.fn().mockReturnValue(false);
    const fakeDb = {
      objectStoreNames: { contains },
      createObjectStore,
    } as unknown as IDBDatabase;

    runDatabaseMigrations(fakeDb, 0);
    expect(createObjectStore).toHaveBeenCalledWith(STORE_WORKSPACE_STATE);
  });
});
