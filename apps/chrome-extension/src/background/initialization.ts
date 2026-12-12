import { InitializationService, TabEventProcessor } from '@tabmind/core';
import { ChromeBrowserAdapter } from '../browser/chrome-adapter.js';
import { APP_NAME, APP_VERSION, CURRENT_PHASE } from '../shared/constants.js';
import { createLogger } from '../shared/logger.js';
import { ChromeTabStateStore } from '../storage/chrome-tab-state-store.js';
import { registerBrowserEventHandlers } from './event-handler.js';

export interface BackgroundRuntime {
  initializationService: InitializationService;
  processor: TabEventProcessor;
  dispose: () => void;
}

/**
 * Wires Chrome adapters and core services and attaches MV3 listeners synchronously.
 */
export function initializeBackgroundServiceWorker(): BackgroundRuntime {
  const lifecycleLogger = createLogger('ServiceWorker');
  const eventLogger = createLogger('BrowserEvents');
  const storageLogger = createLogger('Storage');

  const browserAdapter = new ChromeBrowserAdapter();
  const stateStore = new ChromeTabStateStore(storageLogger);
  const initializationService = new InitializationService(
    browserAdapter,
    stateStore,
    lifecycleLogger,
  );
  const processor = new TabEventProcessor(initializationService, stateStore, eventLogger);

  const dispose = registerBrowserEventHandlers({
    initializationService,
    processor,
    logger: eventLogger,
  });

  lifecycleLogger.info(`${APP_NAME} v${APP_VERSION} worker evaluated — ${CURRENT_PHASE}`);

  return {
    initializationService,
    processor,
    dispose,
  };
}
