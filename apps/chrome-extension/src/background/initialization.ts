import {
  ClassificationService,
  ContextCollector,
  HybridClassifier,
  InitializationService,
  RuleClassifier,
  TabEventProcessor,
  WorkspaceCoordinator,
} from '@tabmind/core';
import { ChromeBrowserAdapter } from '../browser/chrome-adapter.js';
import { OffscreenEmbeddingProvider } from '../intelligence/offscreen-embedding-provider.js';
import { APP_NAME, APP_VERSION, CURRENT_PHASE } from '../shared/constants.js';
import { createLogger } from '../shared/logger.js';
import { ChromeTabStateStore } from '../storage/chrome-tab-state-store.js';
import { ChromePreferencesStore } from '../storage/repositories/preferences-repository.js';
import { IndexedDbWorkspaceStateStore } from '../storage/repositories/workspace-repository.js';
import { registerBrowserEventHandlers } from './event-handler.js';

export interface BackgroundRuntime {
  initializationService: InitializationService;
  processor: TabEventProcessor;
  contextCollector: ContextCollector;
  classificationService: ClassificationService;
  coordinator: WorkspaceCoordinator;
  dispose: () => void;
}

/**
 * Wires Chrome adapters, repositories, and core services and attaches MV3 listeners synchronously.
 */
export function initializeBackgroundServiceWorker(): BackgroundRuntime {
  const lifecycleLogger = createLogger('ServiceWorker');
  const eventLogger = createLogger('BrowserEvents');
  const engineLogger = createLogger('WorkspaceEngine');
  const aiLogger = createLogger('SemanticAI');
  const storageLogger = createLogger('Storage');

  const browserAdapter = new ChromeBrowserAdapter();
  const tabStateStore = new ChromeTabStateStore(storageLogger);
  const workspaceStore = new IndexedDbWorkspaceStateStore(storageLogger);
  const preferencesStore = new ChromePreferencesStore(storageLogger);

  const contextCollector = new ContextCollector();
  const ruleClassifier = new RuleClassifier({ contextCollector });
  const embeddingProvider = new OffscreenEmbeddingProvider(aiLogger);
  const hybridClassifier = new HybridClassifier({
    ruleClassifier,
    embeddingProvider,
    contextCollector,
  });
  const classificationService = new ClassificationService({
    classifier: hybridClassifier,
    contextCollector,
    logger: engineLogger,
  });

  const coordinator = new WorkspaceCoordinator(
    browserAdapter,
    workspaceStore,
    preferencesStore,
    engineLogger,
    {
      contextCollector,
      ruleClassifier,
      classificationService,
    },
  );

  const initializationService = new InitializationService(
    browserAdapter,
    tabStateStore,
    lifecycleLogger,
  );
  const processor = new TabEventProcessor(initializationService, tabStateStore, eventLogger, {
    onBatchProcessed: async (result) => {
      if (result.upsertedTabIds.length > 0) {
        await coordinator.processChangedTabs(result.upsertedTabIds);
      } else if (result.removedTabIds.length > 0) {
        await coordinator.reconcileOnStartup();
      }
    },
  });

  const dispose = registerBrowserEventHandlers({
    initializationService,
    processor,
    logger: eventLogger,
    coordinator,
    browserAdapter,
  });

  lifecycleLogger.info(`${APP_NAME} v${APP_VERSION} worker evaluated — ${CURRENT_PHASE}`);

  return {
    initializationService,
    processor,
    contextCollector,
    classificationService,
    coordinator,
    dispose,
  };
}
