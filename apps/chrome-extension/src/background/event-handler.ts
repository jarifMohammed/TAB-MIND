import type {
  CoreLogger,
  InitializationService,
  TabEventProcessor,
  WorkspaceCoordinator,
} from '@tabmind/core';
import type { ChromeBrowserAdapter } from '../browser/chrome-adapter.js';
import { mapChromeGroupToBrowserGroup } from '../browser/chrome-tab-groups.js';
import { mapChromeTabToBrowserTab } from '../browser/chrome-tabs.js';
import type { PopupRequest, PopupResponse } from '../shared/messages.js';

export interface EventHandlerDeps {
  initializationService: InitializationService;
  processor: TabEventProcessor;
  logger: CoreLogger;
  coordinator?: WorkspaceCoordinator;
  browserAdapter?: ChromeBrowserAdapter;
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

function isPopupRequest(value: unknown): value is PopupRequest {
  return (
    typeof value === 'object' && value !== null && 'type' in value && typeof value.type === 'string'
  );
}

async function handlePopupRequest(
  request: PopupRequest,
  coordinator: WorkspaceCoordinator,
): Promise<PopupResponse> {
  switch (request.type) {
    case 'GET_SNAPSHOT':
      return { ok: true, snapshot: await coordinator.getSnapshot() };

    case 'UPDATE_PREFERENCES':
      await coordinator.updatePreferences(request.preferences);
      return { ok: true, snapshot: await coordinator.getSnapshot() };

    case 'RENAME_WORKSPACE': {
      const renamedWorkspace = await coordinator.renameWorkspace(
        request.workspaceId,
        request.newName,
      );
      return { ok: true, snapshot: await coordinator.getSnapshot(), renamedWorkspace };
    }

    case 'ASSIGN_TAB':
      await coordinator.assignTabToWorkspace(request.tabId, {
        workspaceId: request.workspaceId,
        newWorkspaceName: request.newWorkspaceName,
        category: request.category,
      });
      return { ok: true, snapshot: await coordinator.getSnapshot() };

    case 'UNGROUP_TAB':
      await coordinator.ungroupTab(request.tabId);
      return { ok: true, snapshot: await coordinator.getSnapshot() };

    case 'REORGANIZE_ALL':
      await coordinator.reorganizeAllOpenTabs();
      return { ok: true, snapshot: await coordinator.getSnapshot() };

    case 'CLEAR_WORKSPACE_DATA':
      await coordinator.clearWorkspaceData();
      return { ok: true, snapshot: await coordinator.getSnapshot() };
  }
}

/**
 * Registers all Chrome MV3 lifecycle, tab, tabGroup, window, and message listeners
 * synchronously at service-worker top-level evaluation.
 */
export function registerBrowserEventHandlers(deps: EventHandlerDeps): () => void {
  const { initializationService, processor, logger, coordinator, browserAdapter } = deps;
  const now = deps.now ?? (() => Date.now());

  const onInstalled = (details: chrome.runtime.InstalledDetails): void => {
    logger.info(`runtime_installed reason=${details.reason}`);
    void initializationService
      .initialize(`installed:${details.reason}`)
      .then(async () => {
        if (!coordinator) {
          return;
        }
        if (details.reason === 'update' || details.reason === 'install') {
          await coordinator.reorganizeAllOpenTabs({ force: false });
        } else {
          await coordinator.reconcileOnStartup();
        }
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : 'Unknown initialization error';
        logger.error(`init_failed reason=installed error=${msg}`);
      });
  };

  const onStartup = (): void => {
    logger.info('runtime_startup');
    void initializationService
      .initialize('startup')
      .then(() => coordinator?.reconcileOnStartup())
      .catch((err: unknown) => {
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
    // Ignore groupId echoes triggered by TabMind's own chrome.tabs.group mutations
    const isGroupOnlyChange =
      changeInfo.groupId !== undefined &&
      changeInfo.url === undefined &&
      changeInfo.title === undefined &&
      changeInfo.status === undefined &&
      changeInfo.pinned === undefined;
    if (isGroupOnlyChange && browserAdapter?.isTabMoveSuppressed(tabId)) {
      return;
    }

    if (isGroupOnlyChange && changeInfo.groupId === -1 && coordinator) {
      const targetUrl = tab.url ?? tab.pendingUrl;
      void coordinator.markTabManuallyUngrouped(tabId, targetUrl).catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : 'Unknown manual ungroup error';
        logger.error(`manual_ungroup_failed error=${msg}`);
      });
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

  const onGroupUpdated = (group: chrome.tabGroups.TabGroup): void => {
    if (!coordinator || browserAdapter?.isGroupUpdateSuppressed(group.id)) {
      return;
    }
    void coordinator
      .handleGroupUpdated(mapChromeGroupToBrowserGroup(group))
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : 'Unknown group update error';
        logger.error(`group_update_failed error=${msg}`);
      });
  };

  const onGroupRemoved = (group: chrome.tabGroups.TabGroup): void => {
    if (!coordinator) {
      return;
    }
    void coordinator.handleGroupRemoved(group.id).catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Unknown group removal error';
      logger.error(`group_remove_failed error=${msg}`);
    });
  };

  const onMessage = (
    message: unknown,
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response: PopupResponse) => void,
  ): boolean => {
    if (!coordinator || !isPopupRequest(message)) {
      return false;
    }

    void handlePopupRequest(message, coordinator)
      .then((response) => {
        sendResponse(response);
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : 'Unknown message error';
        logger.error(`message_failed type=${message.type} error=${msg}`);
        sendResponse({ ok: false, error: msg });
      });

    return true;
  };

  chrome.runtime.onInstalled.addListener(onInstalled);
  chrome.runtime.onStartup.addListener(onStartup);
  chrome.tabs.onCreated.addListener(onTabCreated);
  chrome.tabs.onUpdated.addListener(onTabUpdated);
  chrome.tabs.onActivated.addListener(onTabActivated);
  chrome.tabs.onRemoved.addListener(onTabRemoved);
  chrome.windows.onFocusChanged.addListener(onWindowFocusChanged);

  if (coordinator) {
    chrome.tabGroups.onUpdated.addListener(onGroupUpdated);
    chrome.tabGroups.onRemoved.addListener(onGroupRemoved);
    chrome.runtime.onMessage.addListener(onMessage);
  }

  return () => {
    chrome.runtime.onInstalled.removeListener(onInstalled);
    chrome.runtime.onStartup.removeListener(onStartup);
    chrome.tabs.onCreated.removeListener(onTabCreated);
    chrome.tabs.onUpdated.removeListener(onTabUpdated);
    chrome.tabs.onActivated.removeListener(onTabActivated);
    chrome.tabs.onRemoved.removeListener(onTabRemoved);
    chrome.windows.onFocusChanged.removeListener(onWindowFocusChanged);
    if (coordinator) {
      chrome.tabGroups.onUpdated.removeListener(onGroupUpdated);
      chrome.tabGroups.onRemoved.removeListener(onGroupRemoved);
      chrome.runtime.onMessage.removeListener(onMessage);
    }
  };
}
