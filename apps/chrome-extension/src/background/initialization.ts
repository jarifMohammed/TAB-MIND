import { ContextCollector, InitializationService, TabEventProcessor } from '@tabmind/core';
import { ChromeBrowserAdapter } from '../browser/chrome-adapter.js';
import { APP_NAME, APP_VERSION, CURRENT_PHASE } from '../shared/constants.js';
import { createLogger } from '../shared/logger.js';
import { ChromeTabStateStore } from '../storage/chrome-tab-state-store.js';
import { registerBrowserEventHandlers } from './event-handler.js';

export interface BackgroundRuntime {
  initializationService: InitializationService;
  processor: TabEventProcessor;
  contextCollector: ContextCollector;
  dispose: () => void;
}

/**
 * Wires Chrome adapters and core services and attaches MV3 listeners synchronously.
 */
export function initializeBackgroundServiceWorker(): BackgroundRuntime {
  const lifecycleLogger = createLogger('ServiceWorker');
  const eventLogger = createLogger('BrowserEvents');
  const contextLogger = createLogger('ContextCollector');
  const storageLogger = createLogger('Storage');

  const browserAdapter = new ChromeBrowserAdapter();
  const stateStore = new ChromeTabStateStore(storageLogger);
  const contextCollector = new ContextCollector();
  const initializationService = new InitializationService(
    browserAdapter,
    stateStore,
    lifecycleLogger,
  );
  const processor = new TabEventProcessor(initializationService, stateStore, eventLogger, {
    onBatchProcessed: (result, snapshot) => {
      if (result.upsertedTabIds.length === 0) {
        return;
      }

      let collectedCount = 0;
      for (const tabId of result.upsertedTabIds) {
        const record = snapshot.tabs[tabId];
        if (!record || record.restricted) {
          continue;
        }
        contextCollector.collect({
          id: record.id,
          url: record.url,
          title: record.title,
          domain: record.domain,
          pinned: record.pinned,
          windowId: record.windowId,
          active: record.active,
          restricted: record.restricted,
          existingGroupId: record.existingGroupId,
        });
        collectedCount++;
      }

      if (collectedCount > 0) {
        contextLogger.info(
          `collected count=${String(collectedCount)} cacheSize=${String(contextCollector.getCacheSize())}`,
        );
      }
    },
  });

  const dispose = registerBrowserEventHandlers({
    initializationService,
    processor,
    logger: eventLogger,
  });

  lifecycleLogger.info(`${APP_NAME} v${APP_VERSION} worker evaluated — ${CURRENT_PHASE}`);

  return {
    initializationService,
    processor,
    contextCollector,
    dispose,
  };
}
