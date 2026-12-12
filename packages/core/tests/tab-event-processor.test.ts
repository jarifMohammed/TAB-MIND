import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createEmptyTabStateSnapshot,
  InitializationService,
  TabEventProcessor,
  type BrowserAdapter,
  type BrowserTab,
  type CoreLogger,
  type TabStateSnapshot,
  type TabStateStore,
} from '../src/index.js';

function createSpyStore(initial?: TabStateSnapshot): {
  store: TabStateStore;
  saveSpy: ReturnType<typeof vi.fn>;
  getSnapshot: () => TabStateSnapshot;
} {
  let state: TabStateSnapshot = initial ? structuredClone(initial) : createEmptyTabStateSnapshot();
  const saveSpy = vi.fn((next: TabStateSnapshot) => {
    state = structuredClone(next);
    return Promise.resolve();
  });

  return {
    store: {
      loadSnapshot: () => Promise.resolve(structuredClone(state)),
      saveSnapshot: saveSpy,
    },
    saveSpy,
    getSnapshot: () => structuredClone(state),
  };
}

function createSilentLogger(): CoreLogger {
  return {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
}

describe('TabEventProcessor', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('coalesces rapid tab updates into a single debounced batch', async () => {
    const adapter: Pick<BrowserAdapter, 'getTabs' | 'getCurrentWindowId'> = {
      getTabs: vi.fn().mockResolvedValue([]),
      getCurrentWindowId: vi.fn().mockResolvedValue(1),
    };
    const { store, saveSpy, getSnapshot } = createSpyStore();
    const logger = createSilentLogger();
    const init = new InitializationService(adapter, store, logger, { now: () => 100 });
    await init.initialize('startup');
    saveSpy.mockClear();

    const processor = new TabEventProcessor(init, store, logger, {
      debounceMs: 100,
      now: () => 200,
    });

    const initialTab: BrowserTab = {
      id: 5,
      windowId: 1,
      url: 'https://stripe.com',
      title: 'Loading...',
      domain: 'stripe.com',
      pinned: false,
      active: true,
      restricted: false,
    };

    processor.enqueue({ type: 'tab_created', tab: initialTab, timestamp: 150 });
    processor.enqueue({
      type: 'tab_updated',
      tabId: 5,
      tab: { ...initialTab, title: 'Stripe Docs' },
      status: 'loading',
      timestamp: 160,
    });
    processor.enqueue({
      type: 'tab_updated',
      tabId: 5,
      tab: { ...initialTab, url: 'https://docs.stripe.com/payments', title: 'Stripe Payments' },
      status: 'complete',
      timestamp: 180,
    });

    expect(saveSpy).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(100);

    expect(saveSpy).toHaveBeenCalledTimes(1);
    const snapshot = getSnapshot();
    expect(snapshot.tabs[5]?.title).toBe('Stripe Payments');
    expect(snapshot.tabs[5]?.url).toBe('https://docs.stripe.com/payments');
  });

  it('drops pending upserts when a tab is removed before flush', async () => {
    const adapter: Pick<BrowserAdapter, 'getTabs' | 'getCurrentWindowId'> = {
      getTabs: vi.fn().mockResolvedValue([]),
      getCurrentWindowId: vi.fn().mockResolvedValue(1),
    };
    const { store, getSnapshot } = createSpyStore();
    const logger = createSilentLogger();
    const init = new InitializationService(adapter, store, logger);
    await init.initialize('startup');

    const processor = new TabEventProcessor(init, store, logger, { debounceMs: 50 });

    processor.enqueue({
      type: 'tab_created',
      tab: {
        id: 7,
        windowId: 1,
        url: 'https://example.com',
        title: 'Example',
        domain: 'example.com',
        pinned: false,
        active: false,
        restricted: false,
      },
      timestamp: 100,
    });
    processor.enqueue({
      type: 'tab_removed',
      tabId: 7,
      windowId: 1,
      isWindowClosing: false,
      timestamp: 120,
    });

    const result = await processor.flushNow();

    expect(result.upsertedTabIds).toEqual([]);
    expect(getSnapshot().tabs[7]).toBeUndefined();
  });

  it('skips persistence when an update makes no meaningful change (idempotency)', async () => {
    const existingTab: BrowserTab = {
      id: 10,
      windowId: 1,
      url: 'https://postgresql.org/docs',
      title: 'PostgreSQL Docs',
      domain: 'postgresql.org',
      pinned: false,
      active: true,
      restricted: false,
    };
    const adapter: Pick<BrowserAdapter, 'getTabs' | 'getCurrentWindowId'> = {
      getTabs: vi.fn().mockResolvedValue([existingTab]),
      getCurrentWindowId: vi.fn().mockResolvedValue(1),
    };
    const { store, saveSpy } = createSpyStore();
    const logger = createSilentLogger();
    const init = new InitializationService(adapter, store, logger);
    await init.initialize('startup');
    saveSpy.mockClear();

    const processor = new TabEventProcessor(init, store, logger, { debounceMs: 50 });
    processor.enqueue({
      type: 'tab_updated',
      tabId: 10,
      tab: existingTab,
      status: 'complete',
      timestamp: 300,
    });

    const result = await processor.flushNow();
    expect(result.persisted).toBe(false);
    expect(saveSpy).not.toHaveBeenCalled();
  });

  it('updates active tab state scoped to the target window and tracks window focus', async () => {
    const tabs: BrowserTab[] = [
      {
        id: 1,
        windowId: 100,
        url: 'https://a.com',
        title: 'A',
        domain: 'a.com',
        pinned: false,
        active: true,
        restricted: false,
      },
      {
        id: 2,
        windowId: 100,
        url: 'https://b.com',
        title: 'B',
        domain: 'b.com',
        pinned: false,
        active: false,
        restricted: false,
      },
      {
        id: 3,
        windowId: 200,
        url: 'https://c.com',
        title: 'C',
        domain: 'c.com',
        pinned: false,
        active: true,
        restricted: false,
      },
    ];
    const adapter: Pick<BrowserAdapter, 'getTabs' | 'getCurrentWindowId'> = {
      getTabs: vi.fn().mockResolvedValue(tabs),
      getCurrentWindowId: vi.fn().mockResolvedValue(100),
    };
    const { store, getSnapshot } = createSpyStore();
    const logger = createSilentLogger();
    const init = new InitializationService(adapter, store, logger);

    const processor = new TabEventProcessor(init, store, logger, { debounceMs: 50 });
    processor.enqueue({ type: 'tab_activated', tabId: 2, windowId: 100, timestamp: 400 });
    processor.enqueue({ type: 'window_focused', windowId: 200, timestamp: 410 });

    const result = await processor.flushNow();
    expect(result.persisted).toBe(true);

    const snapshot = getSnapshot();
    expect(snapshot.tabs[1]?.active).toBe(false);
    expect(snapshot.tabs[2]?.active).toBe(true);
    expect(snapshot.tabs[3]?.active).toBe(true);
    expect(snapshot.lastFocusedWindowId).toBe(200);
  });

  it('never logs raw URLs or page titles', async () => {
    const adapter: Pick<BrowserAdapter, 'getTabs' | 'getCurrentWindowId'> = {
      getTabs: vi.fn().mockResolvedValue([]),
      getCurrentWindowId: vi.fn().mockResolvedValue(1),
    };
    const { store } = createSpyStore();
    const infoSpy = vi.fn();
    const logger: CoreLogger = {
      info: infoSpy,
      warn: vi.fn(),
      error: vi.fn(),
    };
    const init = new InitializationService(adapter, store, logger);
    const processor = new TabEventProcessor(init, store, logger, { debounceMs: 10 });

    processor.enqueue({
      type: 'tab_created',
      tab: {
        id: 88,
        windowId: 1,
        url: 'https://secret.example.com/reset?token=super-secret-value',
        title: 'Private Account Reset',
        domain: 'secret.example.com',
        pinned: false,
        active: true,
        restricted: false,
      },
      timestamp: 100,
    });

    await processor.flushNow();

    const allLogCalls = infoSpy.mock.calls.flat().join('\n');
    expect(allLogCalls).not.toContain('super-secret-value');
    expect(allLogCalls).not.toContain('Private Account Reset');
    expect(allLogCalls).not.toContain('secret.example.com');
  });

  it('triggers processing once when status transitions to complete even if URL and title stay unchanged', async () => {
    const adapter: Pick<BrowserAdapter, 'getTabs' | 'getCurrentWindowId'> = {
      getTabs: vi.fn().mockResolvedValue([]),
      getCurrentWindowId: vi.fn().mockResolvedValue(1),
    };
    const { store } = createSpyStore();
    const logger = createSilentLogger();
    const init = new InitializationService(adapter, store, logger);
    await init.initialize('startup');

    const processor = new TabEventProcessor(init, store, logger, { debounceMs: 10 });
    const tab: BrowserTab = {
      id: 40,
      windowId: 1,
      url: 'https://airtable.com/app123/form',
      title: 'Airtable',
      domain: 'airtable.com',
      pinned: false,
      active: true,
      restricted: false,
    };

    processor.enqueue({ type: 'tab_updated', tabId: 40, tab, status: 'loading', timestamp: 100 });
    const loadingResult = await processor.flushNow();
    expect(loadingResult.upsertedTabIds).toEqual([40]);

    processor.enqueue({ type: 'tab_updated', tabId: 40, tab, status: 'complete', timestamp: 200 });
    const completeResult = await processor.flushNow();
    expect(completeResult.upsertedTabIds).toEqual([40]);

    // Subsequent duplicate complete without URL/title change is idempotent
    processor.enqueue({ type: 'tab_updated', tabId: 40, tab, status: 'complete', timestamp: 300 });
    const dupResult = await processor.flushNow();
    expect(dupResult.upsertedTabIds).toEqual([]);
  });
});
