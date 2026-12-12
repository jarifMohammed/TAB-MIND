export {
  DEFAULT_USER_PREFERENCES,
  EXTENSION_METADATA,
  type BrowserTab,
  type Classification,
  type ClassificationSource,
  type UserPreferences,
  type Workspace,
} from './domain/models.js';

export {
  extractBasicHostname,
  isRestrictedUrl,
  type BrowserEvent,
  type BrowserEventType,
  type TabActivatedEvent,
  type TabCreatedEvent,
  type TabRemovedEvent,
  type TabUpdatedEvent,
  type WindowFocusedEvent,
} from './domain/events.js';

export type { BrowserAdapter } from './ports/browser-adapter.js';
export type { CoreLogger } from './ports/logger.js';
export {
  createEmptyTabStateSnapshot,
  type TabStateSnapshot,
  type TabStateStore,
  type TrackedTabRecord,
} from './ports/tab-state-store.js';

export {
  hasTrackedTabChanged,
  InitializationService,
  toTrackedTabRecord,
  type InitializationOptions,
} from './services/initialization-service.js';

export {
  TabEventProcessor,
  type BatchProcessResult,
  type TabEventProcessorOptions,
} from './services/tab-event-processor.js';
