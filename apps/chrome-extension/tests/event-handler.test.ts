import type {
  CoreLogger,
  InitializationService,
  TabEventProcessor,
  WorkspaceCoordinator,
} from '@tabmind/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChromeBrowserAdapter } from '../src/browser/chrome-adapter.js';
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

  it('wires tabGroups, popup runtime messages, and echo suppression when coordinator is provided', async () => {
    const onInstalled = createListenerMock<(details: chrome.runtime.InstalledDetails) => void>();
    const onStartup = createListenerMock<() => void>();
    const onMessage =
      createListenerMock<
        (
          message: unknown,
          sender: chrome.runtime.MessageSender,
          sendResponse: (response: unknown) => void,
        ) => boolean
      >();
    const onCreated = createListenerMock<(tab: chrome.tabs.Tab) => void>();
    const onUpdated =
      createListenerMock<
        (tabId: number, changeInfo: chrome.tabs.TabChangeInfo, tab: chrome.tabs.Tab) => void
      >();
    const onActivated = createListenerMock<(activeInfo: chrome.tabs.TabActiveInfo) => void>();
    const onRemoved =
      createListenerMock<(tabId: number, removeInfo: chrome.tabs.TabRemoveInfo) => void>();
    const onFocusChanged = createListenerMock<(windowId: number) => void>();
    const onGroupUpdated = createListenerMock<(group: chrome.tabGroups.TabGroup) => void>();
    const onGroupRemoved = createListenerMock<(group: chrome.tabGroups.TabGroup) => void>();

    vi.stubGlobal('chrome', {
      runtime: { onInstalled, onStartup, onMessage },
      tabs: { onCreated, onUpdated, onActivated, onRemoved },
      windows: { WINDOW_ID_NONE: -1, onFocusChanged },
      tabGroups: { onUpdated: onGroupUpdated, onRemoved: onGroupRemoved },
    });

    const handleGroupUpdated = vi.fn().mockResolvedValue(undefined);
    const handleGroupRemoved = vi.fn().mockResolvedValue(undefined);
    const reorganizeAllOpenTabs = vi.fn().mockResolvedValue(undefined);
    const markTabManuallyUngrouped = vi.fn().mockResolvedValue(undefined);
    const getSnapshot = vi.fn().mockResolvedValue({
      preferences: { automaticGrouping: true },
      workspaces: [],
      tabs: [],
      assignments: {},
    });
    const enqueue = vi.fn();

    const dispose = registerBrowserEventHandlers({
      initializationService: {
        initialize: vi.fn().mockResolvedValue(undefined),
      } as unknown as InitializationService,
      processor: { enqueue } as unknown as TabEventProcessor,
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      coordinator: {
        handleGroupUpdated,
        handleGroupRemoved,
        reorganizeAllOpenTabs,
        markTabManuallyUngrouped,
        getSnapshot,
        reconcileOnStartup: vi.fn().mockResolvedValue(undefined),
      } as unknown as WorkspaceCoordinator,
      browserAdapter: {
        isTabMoveSuppressed: vi.fn().mockImplementation((id: number) => id === 5),
        isGroupUpdateSuppressed: vi.fn().mockImplementation((id: number) => id === 99),
      } as unknown as ChromeBrowserAdapter,
    });

    // Update install automatically reconciles and reorganizes open tabs without manual intervention
    onInstalled.emit({ reason: 'update', previousVersion: '0.1.0' });
    await Promise.resolve();
    await Promise.resolve();
    expect(reorganizeAllOpenTabs).toHaveBeenCalledWith({ force: false });

    // Suppressed tab groupId echo should not enqueue
    onUpdated.emit(5, { groupId: 10 }, makeChromeTab({ id: 5, url: 'https://github.com' }));
    expect(enqueue).not.toHaveBeenCalled();

    // Unsuppressed user drag-out (groupId: -1) records manual ungroup instead of re-enqueueing
    onUpdated.emit(
      6,
      { groupId: -1 },
      makeChromeTab({ id: 6, url: 'https://www.amd.com/en.html', groupId: -1 }),
    );
    expect(markTabManuallyUngrouped).toHaveBeenCalledWith(6, 'https://www.amd.com/en.html');
    expect(enqueue).not.toHaveBeenCalled();

    // Suppressed group update should not call coordinator; unsuppressed one should
    onGroupUpdated.emit({ id: 99, windowId: 1, title: 'Echo', color: 'blue', collapsed: false });
    expect(handleGroupUpdated).not.toHaveBeenCalled();

    onGroupUpdated.emit({ id: 10, windowId: 1, title: 'Sprint', color: 'green', collapsed: false });
    expect(handleGroupUpdated).toHaveBeenCalledWith(
      expect.objectContaining({ id: 10, title: 'Sprint', color: 'green' }),
    );

    onGroupRemoved.emit({ id: 10, windowId: 1, title: 'Sprint', color: 'green', collapsed: false });
    expect(handleGroupRemoved).toHaveBeenCalledWith(10);

    const sendResponse = vi.fn();
    const listener = onMessage.listeners[0];
    const isAsync = listener?.({ type: 'GET_SNAPSHOT' }, {}, sendResponse);
    expect(isAsync).toBe(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(sendResponse).toHaveBeenCalledWith(expect.objectContaining({ ok: true }));

    dispose();
    expect(onGroupUpdated.listeners).toHaveLength(0);
    expect(onGroupRemoved.listeners).toHaveLength(0);
    expect(onMessage.listeners).toHaveLength(0);
  });
});
