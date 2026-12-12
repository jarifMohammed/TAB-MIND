import type { CoreLogger, InitializationService, TabEventProcessor } from '@tabmind/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerBrowserEventHandlers } from '../src/background/event-handler.js';

interface ListenerMock<T extends (...args: never[]) => void> {
  listeners: T[];
  addListener: ReturnType<typeof vi.fn>;
  removeListener: ReturnType<typeof vi.fn>;
  emit: (...args: Parameters<T>) => void;
}

function createListenerMock<T extends (...args: never[]) => void>(): ListenerMock<T> {
  const listeners: T[] = [];
  return {
    listeners,
    addListener: vi.fn((fn: T) => {
      listeners.push(fn);
    }),
    removeListener: vi.fn((fn: T) => {
      const idx = listeners.indexOf(fn);
      if (idx >= 0) {
        listeners.splice(idx, 1);
      }
    }),
    emit: (...args: Parameters<T>) => {
      for (const fn of [...listeners]) {
        fn(...args);
      }
    },
  };
}

function makeChromeTab(overrides: Partial<chrome.tabs.Tab> = {}): chrome.tabs.Tab {
  return {
    id: 1,
    index: 0,
    windowId: 10,
    highlighted: false,
    active: false,
    pinned: false,
    incognito: false,
    discarded: false,
    autoDiscardable: true,
    groupId: -1,
    frozen: false,
    ...overrides,
  } as chrome.tabs.Tab;
}

describe('registerBrowserEventHandlers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('wires Chrome lifecycle, tab, and window events and cleans up on dispose', () => {
    const onInstalled = createListenerMock<(details: chrome.runtime.InstalledDetails) => void>();
    const onStartup = createListenerMock<() => void>();
    const onCreated = createListenerMock<(tab: chrome.tabs.Tab) => void>();
    const onUpdated =
      createListenerMock<
        (tabId: number, changeInfo: chrome.tabs.TabChangeInfo, tab: chrome.tabs.Tab) => void
      >();
    const onActivated = createListenerMock<(activeInfo: chrome.tabs.TabActiveInfo) => void>();
    const onRemoved =
      createListenerMock<(tabId: number, removeInfo: chrome.tabs.TabRemoveInfo) => void>();
    const onFocusChanged = createListenerMock<(windowId: number) => void>();

    vi.stubGlobal('chrome', {
      runtime: { onInstalled, onStartup },
      tabs: { onCreated, onUpdated, onActivated, onRemoved },
      windows: { WINDOW_ID_NONE: -1, onFocusChanged },
    });

    const initialize = vi.fn().mockResolvedValue(undefined);
    const enqueue = vi.fn();
    const logger: CoreLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

    const dispose = registerBrowserEventHandlers({
      initializationService: { initialize } as unknown as InitializationService,
      processor: { enqueue } as unknown as TabEventProcessor,
      logger,
      now: () => 1000,
    });

    onInstalled.emit({ reason: 'install' });
    onStartup.emit();
    expect(initialize).toHaveBeenCalledWith('installed:install');
    expect(initialize).toHaveBeenCalledWith('startup');

    // Noise-only updates (like favIconUrl) should not enqueue work
    onUpdated.emit(
      1,
      { favIconUrl: 'https://example.com/favicon.ico' },
      makeChromeTab({ id: 1, url: 'https://example.com' }),
    );
    expect(enqueue).not.toHaveBeenCalled();

    onCreated.emit(makeChromeTab({ id: 11, url: 'https://github.com', title: 'GitHub' }));
    onUpdated.emit(
      11,
      { status: 'complete', title: 'GitHub Explore' },
      makeChromeTab({ id: 11, url: 'https://github.com', title: 'GitHub Explore' }),
    );
    onActivated.emit({ tabId: 11, windowId: 10 });
    onRemoved.emit(11, { windowId: 10, isWindowClosing: false });
    onFocusChanged.emit(-1);

    expect(enqueue).toHaveBeenCalledTimes(5);
    expect(enqueue).toHaveBeenNthCalledWith(
      5,
      expect.objectContaining({ type: 'window_focused', windowId: null }),
    );

    dispose();
    expect(onInstalled.listeners).toHaveLength(0);
    expect(onStartup.listeners).toHaveLength(0);
    expect(onCreated.listeners).toHaveLength(0);
    expect(onUpdated.listeners).toHaveLength(0);
    expect(onActivated.listeners).toHaveLength(0);
    expect(onRemoved.listeners).toHaveLength(0);
    expect(onFocusChanged.listeners).toHaveLength(0);
  });
});
