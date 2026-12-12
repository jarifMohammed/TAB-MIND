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

export type { DomainInfo, NormalizedUrlInfo, TabContext } from './domain/context.js';
export { isTrackingQueryParam, normalizeUrl } from './context/url-normalizer.js';
export { extractDomainInfo, extractRegistrableDomain } from './context/domain-extractor.js';
export {
  extractTitleKeywords,
  extractUrlKeywords,
  mergeKeywords,
  normalizeText,
} from './context/keyword-extractor.js';
export { ContextCollector, type ContextCollectorOptions } from './context/context-collector.js';

export {
  CLASSIFICATION_CATEGORIES,
  INITIAL_CATEGORIES,
  type BuiltInCategory,
} from './intelligence/categories.js';
export {
  clampConfidence,
  DEFAULT_CONFIDENCE_THRESHOLDS,
  evaluateConfidence,
  type ConfidencePolicyAction,
  type ConfidenceThresholds,
} from './intelligence/confidence.js';
export {
  DEFAULT_DOMAIN_RULES,
  DEFAULT_KEYWORD_RULES,
  type DomainRule,
  type KeywordRuleSet,
} from './intelligence/rules.js';
export {
  RuleClassifier,
  type Classifier,
  type ClassifyOptions,
  type RuleClassifierConfig,
  type WorkspaceContextHint,
} from './intelligence/classifier.js';
export {
  ClassificationService,
  type ClassificationResultItem,
  type ClassificationServiceOptions,
} from './intelligence/classification-service.js';
