import { APP_NAME, APP_VERSION, CURRENT_PHASE } from '../shared/constants.js';
import { createLogger } from '../shared/logger.js';

const logger = createLogger('ServiceWorker');

chrome.runtime.onInstalled.addListener((details) => {
  logger.info(`${APP_NAME} v${APP_VERSION} installed (${details.reason}) — ${CURRENT_PHASE}`);
});

chrome.runtime.onStartup.addListener(() => {
  logger.info(`${APP_NAME} v${APP_VERSION} started — ${CURRENT_PHASE}`);
});
