import {
  ClassificationService,
  ContextCollector,
  InitializationService,
  RuleClassifier,
  TabEventProcessor,
  type BrowserTab,
} from '@tabmind/core';
import { ChromeBrowserAdapter } from '../browser/chrome-adapter.js';
import { APP_NAME, APP_VERSION, CURRENT_PHASE } from '../shared/constants.js';
import { createLogger } from '../shared/logger.js';
import { ChromeTabStateStore } from '../storage/chrome-tab-state-store.js';
import { registerBrowserEventHandlers } from './event-handler.js';

export interface BackgroundRuntime {
  initializationService: InitializationService;
  processor: TabEventProcessor;
  contextCollector: ContextCollector;
  classificationService: ClassificationService;
  dispose: () => void;
}

/**
 * Wires Chrome adapters and core services and attaches MV3 listeners synchronously.
 */
export function initializeBackgroundServiceWorker(): BackgroundRuntime {
  const lifecycleLogger = createLogger('ServiceWorker');
  const eventLogger = createLogger('BrowserEvents');
  const classifierLogger = createLogger('Classifier');
  const storageLogger = createLogger('Storage');

  const browserAdapter = new ChromeBrowserAdapter();
  const stateStore = new ChromeTabStateStore(storageLogger);
  const contextCollector = new ContextCollector();
  const classifier = new RuleClassifier({ contextCollector });
  const classificationService = new ClassificationService({
    classifier,
    contextCollector,
    logger: classifierLogger,
  });

  const initializationService = new InitializationService(
    browserAdapter,
    stateStore,
    lifecycleLogger,
  );
  const processor = new TabEventProcessor(initializationService, stateStore, eventLogger, {
    onBatchProcessed: async (result, snapshot) => {
      if (result.upsertedTabIds.length === 0) {
        return;
      }

      const tabsToClassify: BrowserTab[] = [];
      for (const tabId of result.upsertedTabIds) {
        const record = snapshot.tabs[tabId];
        if (!record || record.restricted) {
          continue;
        }
        tabsToClassify.push({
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
      }

      if (tabsToClassify.length > 0) {
        await classificationService.classifyBatch(tabsToClassify);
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
    classificationService,
    dispose,
  };
}
