import type { CoreLogger, InitializationService, TabEventProcessor } from '@tabmind/core';
import { mapChromeTabToBrowserTab } from '../browser/chrome-tabs.js';

export interface EventHandlerDeps {
  initializationService: InitializationService;
  processor: TabEventProcessor;
  logger: CoreLogger;
  now?: () => number;
}

function isRelevantTabChange(changeInfo: chrome.tabs.TabChangeInfo): boolean {
  return (
    changeInfo.url !== undefined ||
    changeInfo.title !== undefined ||
    changeInfo.status === 'complete' ||
    changeInfo.pinned !== undefined ||
    changeInfo.groupId !== undefined
  );
}

/**
 * Registers all Chrome MV3 lifecycle, tab, and window listeners synchronously
 * at service-worker top-level evaluation.
 */
export function registerBrowserEventHandlers(deps: EventHandlerDeps): () => void {
  const { initializationService, processor, logger } = deps;
  const now = deps.now ?? (() => Date.now());

  const onInstalled = (details: chrome.runtime.InstalledDetails): void => {
    logger.info(`runtime_installed reason=${details.reason}`);
    void initializationService.initialize(`installed:${details.reason}`).catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Unknown initialization error';
      logger.error(`init_failed reason=installed error=${msg}`);
    });
  };

  const onStartup = (): void => {
    logger.info('runtime_startup');
    void initializationService.initialize('startup').catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Unknown initialization error';
      logger.error(`init_failed reason=startup error=${msg}`);
    });
  };

  const onTabCreated = (tab: chrome.tabs.Tab): void => {
    const mapped = mapChromeTabToBrowserTab(tab);
    if (!mapped) {
      return;
    }
    processor.enqueue({
      type: 'tab_created',
      tab: mapped,
      timestamp: now(),
    });
  };

  const onTabUpdated = (
    tabId: number,
    changeInfo: chrome.tabs.TabChangeInfo,
    tab: chrome.tabs.Tab,
  ): void => {
    if (!isRelevantTabChange(changeInfo)) {
      return;
    }
    const mapped = mapChromeTabToBrowserTab(tab);
    if (!mapped) {
      return;
    }
    processor.enqueue({
      type: 'tab_updated',
      tabId,
      tab: mapped,
      status: changeInfo.status,
      timestamp: now(),
    });
  };

  const onTabActivated = (activeInfo: chrome.tabs.TabActiveInfo): void => {
    processor.enqueue({
      type: 'tab_activated',
      tabId: activeInfo.tabId,
      windowId: activeInfo.windowId,
      timestamp: now(),
    });
  };

  const onTabRemoved = (tabId: number, removeInfo: chrome.tabs.TabRemoveInfo): void => {
    processor.enqueue({
      type: 'tab_removed',
      tabId,
      windowId: removeInfo.windowId,
      isWindowClosing: removeInfo.isWindowClosing,
      timestamp: now(),
    });
  };

  const onWindowFocusChanged = (windowId: number): void => {
    const noneId = chrome.windows.WINDOW_ID_NONE;
    const normalizedId = windowId === noneId || windowId < 0 ? null : windowId;
    processor.enqueue({
      type: 'window_focused',
      windowId: normalizedId,
      timestamp: now(),
    });
  };

  chrome.runtime.onInstalled.addListener(onInstalled);
  chrome.runtime.onStartup.addListener(onStartup);
  chrome.tabs.onCreated.addListener(onTabCreated);
  chrome.tabs.onUpdated.addListener(onTabUpdated);
  chrome.tabs.onActivated.addListener(onTabActivated);
  chrome.tabs.onRemoved.addListener(onTabRemoved);
  chrome.windows.onFocusChanged.addListener(onWindowFocusChanged);

  return () => {
    chrome.runtime.onInstalled.removeListener(onInstalled);
    chrome.runtime.onStartup.removeListener(onStartup);
    chrome.tabs.onCreated.removeListener(onTabCreated);
    chrome.tabs.onUpdated.removeListener(onTabUpdated);
    chrome.tabs.onActivated.removeListener(onTabActivated);
    chrome.tabs.onRemoved.removeListener(onTabRemoved);
    chrome.windows.onFocusChanged.removeListener(onWindowFocusChanged);
  };
}
