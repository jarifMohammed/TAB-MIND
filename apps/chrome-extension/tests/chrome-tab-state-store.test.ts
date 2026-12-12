import { createEmptyTabStateSnapshot, type CoreLogger, type TabStateSnapshot } from '@tabmind/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ChromeTabStateStore,
  TAB_STATE_STORAGE_KEY,
} from '../src/storage/chrome-tab-state-store.js';

function createSpyLogger(): { logger: CoreLogger; warnSpy: ReturnType<typeof vi.fn> } {
  const warnSpy = vi.fn();
  return {
    logger: {
      info: vi.fn(),
      warn: warnSpy,
      error: vi.fn(),
    },
    warnSpy,
  };
}

describe('ChromeTabStateStore', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns an empty snapshot when storage has no saved entry', async () => {
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: vi.fn().mockResolvedValue({}),
          set: vi.fn().mockResolvedValue(undefined),
        },
      },
    });

    const { logger } = createSpyLogger();
    const store = new ChromeTabStateStore(logger);
    const snapshot = await store.loadSnapshot();
    expect(snapshot).toEqual(createEmptyTabStateSnapshot());
  });

  it('persists and loads valid snapshots', async () => {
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

    const { logger } = createSpyLogger();
    const store = new ChromeTabStateStore(logger);
    const expected: TabStateSnapshot = {
      schemaVersion: 1,
      lastFocusedWindowId: 4,
      lastInitializedAt: 12345,
      tabs: {
        3: {
          id: 3,
          windowId: 4,
          url: 'https://example.com',
          title: 'Example',
          domain: 'example.com',
          pinned: false,
          active: true,
          restricted: false,
          updatedAt: 12345,
        },
      },
    };

    await store.saveSnapshot(expected);
    const loaded = await store.loadSnapshot();
    expect(loaded).toEqual(expected);
  });

  it('resets safely when stored snapshot fails schema validation', async () => {
    const { logger, warnSpy } = createSpyLogger();
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: vi.fn().mockResolvedValue({
            [TAB_STATE_STORAGE_KEY]: { schemaVersion: 99, tabs: 'corrupted' },
          }),
          set: vi.fn().mockResolvedValue(undefined),
        },
      },
    });

    const store = new ChromeTabStateStore(logger);
    const snapshot = await store.loadSnapshot();

    expect(snapshot).toEqual(createEmptyTabStateSnapshot());
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });
});
