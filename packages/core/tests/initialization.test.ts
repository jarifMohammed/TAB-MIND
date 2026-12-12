import { describe, expect, it, vi } from 'vitest';
import {
  createEmptyTabStateSnapshot,
  InitializationService,
  type BrowserAdapter,
  type BrowserTab,
  type CoreLogger,
  type TabStateSnapshot,
  type TabStateStore,
} from '../src/index.js';

function createMemoryStore(initial?: TabStateSnapshot): TabStateStore {
  let state: TabStateSnapshot = initial ? structuredClone(initial) : createEmptyTabStateSnapshot();
  return {
    loadSnapshot: () => Promise.resolve(structuredClone(state)),
    saveSnapshot: (next) => {
      state = structuredClone(next);
      return Promise.resolve();
    },
  };
}

function createSilentLogger(): CoreLogger {
  return {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
}

describe('InitializationService', () => {
  it('reconciles live tabs and removes closed tabs after restart', async () => {
    const previous = createEmptyTabStateSnapshot();
    previous.tabs[1] = {
      id: 1,
      windowId: 10,
      url: 'https://github.com/org/repo',
      title: 'Repo',
      domain: 'github.com',
      pinned: false,
      active: true,
      restricted: false,
      updatedAt: 100,
    };
    previous.tabs[99] = {
      id: 99,
      windowId: 10,
      url: 'https://stale.example.com',
      title: 'Closed while browser off',
      domain: 'stale.example.com',
      pinned: false,
      active: false,
      restricted: false,
      updatedAt: 100,
    };

    const liveTabs: BrowserTab[] = [
      {
        id: 1,
        windowId: 10,
        url: 'https://github.com/org/repo',
        title: 'Repo',
        domain: 'github.com',
        pinned: false,
        active: true,
        restricted: false,
      },
      {
        id: 2,
        windowId: 10,
        url: 'chrome://settings',
        title: 'Settings',
        domain: '',
        pinned: false,
        active: false,
        restricted: true,
      },
    ];

    const adapter: BrowserAdapter = {
      getTabs: vi.fn().mockResolvedValue(liveTabs),
      getTab: vi.fn().mockResolvedValue(null),
      getCurrentWindowId: vi.fn().mockResolvedValue(10),
    };

    const store = createMemoryStore(previous);
    const service = new InitializationService(adapter, store, createSilentLogger(), {
      now: () => 500,
    });

    const snapshot = await service.initialize('startup');

    expect(Object.keys(snapshot.tabs)).toEqual(['1', '2']);
    expect(snapshot.tabs[99]).toBeUndefined();
    expect(snapshot.tabs[1]?.updatedAt).toBe(100); // Unchanged record preserved
    expect(snapshot.tabs[2]?.restricted).toBe(true);
    expect(snapshot.tabs[2]?.url).toBe('');
    expect(snapshot.tabs[2]?.title).toBe('');
    expect(snapshot.lastFocusedWindowId).toBe(10);
    expect(snapshot.lastInitializedAt).toBe(500);
  });

  it('deduplicates concurrent initialization calls and repeated ensureInitialized', async () => {
    const getTabs = vi.fn().mockResolvedValue([]);
    const adapter: BrowserAdapter = {
      getTabs,
      getTab: vi.fn().mockResolvedValue(null),
      getCurrentWindowId: vi.fn().mockResolvedValue(null),
    };

    const service = new InitializationService(adapter, createMemoryStore(), createSilentLogger());

    await Promise.all([
      service.initialize('startup'),
      service.initialize('installed'),
      service.ensureInitialized(),
    ]);

    expect(getTabs).toHaveBeenCalledTimes(1);

    await service.ensureInitialized();
    expect(getTabs).toHaveBeenCalledTimes(1);
  });
});
