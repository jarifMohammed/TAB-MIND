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

export type { BrowserAdapter, BrowserGroup, GroupOptions } from './ports/browser-adapter.js';
export type { PreferencesStore, WorkspaceStateStore } from './ports/workspace-store.js';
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
  DEFAULT_PATH_RULES,
  DEFAULT_SUBDOMAIN_RULES,
  type DomainRule,
  type KeywordRuleSet,
  type PathPatternRule,
  type SubdomainPatternRule,
} from './intelligence/rules.js';
export { cosineSimilarity, isValidEmbeddingVector } from './intelligence/similarity.js';
export type { EmbeddingProvider } from './intelligence/embedding-provider.js';
export {
  HybridClassifier,
  type CategoryPrototype,
  type HybridClassifierOptions,
} from './intelligence/hybrid-classifier.js';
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

export {
  CHROME_GROUP_COLORS,
  createEmptyWorkspaceState,
  CURRENT_CLASSIFIER_VERSION,
  type AssignmentSource,
  type CachedClassificationEntry,
  type PendingReassignment,
  type PersistedWorkspaceState,
  type TabAssignment,
  type TabGroupColor,
  type WorkspaceGroupBinding,
} from './workspace/types.js';
export {
  GroupingPolicy,
  isDomainExcluded,
  type GroupingPolicyConfig,
  type PolicyEvaluation,
} from './workspace/grouping-policy.js';
export { WorkspaceMatcher, type WorkspaceMatch } from './workspace/workspace-matcher.js';
export { WorkspaceManager } from './workspace/workspace-manager.js';
export {
  resolveDefaultWorkspaceName,
  WorkspaceEngine,
  type ClassifiedTabInput,
  type DesiredTabGrouping,
  type WorkspaceEngineOptions,
  type WorkspaceProcessResult,
} from './workspace/workspace-engine.js';
export { GroupReconciler, type GroupSyncResult } from './workspace/group-reconciler.js';
export {
  WorkspaceCoordinator,
  type CoordinatorSnapshot,
  type WorkspaceCoordinatorOptions,
} from './workspace/workspace-coordinator.js';
