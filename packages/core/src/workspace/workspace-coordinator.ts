import { ContextCollector } from '../context/context-collector.js';
import type { BrowserTab, Classification, UserPreferences, Workspace } from '../domain/models.js';
import { ClassificationService } from '../intelligence/classification-service.js';
import { RuleClassifier } from '../intelligence/classifier.js';
import type { BrowserAdapter, BrowserGroup } from '../ports/browser-adapter.js';
import type { CoreLogger } from '../ports/logger.js';
import type { PreferencesStore, WorkspaceStateStore } from '../ports/workspace-store.js';
import { GroupReconciler } from './group-reconciler.js';
import { isDomainExcluded } from './grouping-policy.js';
import {
  createEmptyWorkspaceState,
  CURRENT_CLASSIFIER_VERSION,
  type PersistedWorkspaceState,
  type TabGroupColor,
} from './types.js';
import { WorkspaceEngine, type ClassifiedTabInput } from './workspace-engine.js';
import { WorkspaceManager } from './workspace-manager.js';

export interface WorkspaceCoordinatorOptions {
  contextCollector?: ContextCollector;
  ruleClassifier?: RuleClassifier;
  classificationService?: ClassificationService;
  workspaceEngine?: WorkspaceEngine;
  groupReconciler?: GroupReconciler;
  workspaceManager?: WorkspaceManager;
  now?: () => number;
}

export interface CoordinatorSnapshot {
  preferences: UserPreferences;
  workspaces: Workspace[];
  tabs: BrowserTab[];
  assignments: Record<number, { workspaceId: string; source: 'auto' | 'manual' }>;
}

const MAX_PERSISTED_CACHE_ENTRIES = 300;

/**
 * Serialized application coordinator uniting ContextCollector, ClassificationService,
 * WorkspaceEngine, GroupReconciler, and persistent storage ports.
 */
export class WorkspaceCoordinator {
  private readonly contextCollector: ContextCollector;
  private readonly ruleClassifier: RuleClassifier;
  private readonly classificationService: ClassificationService;
  private readonly workspaceEngine: WorkspaceEngine;
  private readonly groupReconciler: GroupReconciler;
  private readonly workspaceManager: WorkspaceManager;
  private readonly logger: CoreLogger;
  private readonly now: () => number;
  private mutationQueue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly browserAdapter: BrowserAdapter,
    private readonly stateStore: WorkspaceStateStore,
    private readonly preferencesStore: PreferencesStore,
    logger: CoreLogger,
    options: WorkspaceCoordinatorOptions = {},
  ) {
    this.logger = logger;
    this.now = options.now ?? (() => Date.now());
    this.contextCollector = options.contextCollector ?? new ContextCollector({ now: this.now });
    this.ruleClassifier =
      options.ruleClassifier ?? new RuleClassifier({ contextCollector: this.contextCollector });
    this.classificationService =
      options.classificationService ??
      new ClassificationService({
        classifier: this.ruleClassifier,
        contextCollector: this.contextCollector,
        logger,
      });
    this.workspaceManager = options.workspaceManager ?? new WorkspaceManager();
    this.workspaceEngine =
      options.workspaceEngine ??
      new WorkspaceEngine({
        classificationService: this.classificationService,
        manager: this.workspaceManager,
        now: this.now,
      });
    this.groupReconciler =
      options.groupReconciler ??
      new GroupReconciler(browserAdapter, logger, this.workspaceManager, this.now);
  }

  private enqueueExclusive<T>(task: () => Promise<T>): Promise<T> {
    const next = this.mutationQueue.then(task, task);
    this.mutationQueue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  reconcileOnStartup(): Promise<void> {
    return this.enqueueExclusive(async () => {
      const [preferences, state, initialTabs, initialGroups] = await Promise.all([
        this.preferencesStore.loadPreferences(),
        this.stateStore.loadState(),
        this.browserAdapter.getTabs(),
        this.browserAdapter.getGroups(),
      ]);

      const migration = await this.migrateClassifierStateIfNeeded(
        state,
        initialTabs,
        initialGroups,
      );
      const liveTabs = migration.liveTabs;
      const liveGroups = migration.liveGroups;

      const reconciled = this.groupReconciler.reconcileWithBrowser(
        state,
        liveTabs,
        liveGroups,
        preferences,
      );
      const prunedOverrides = this.pruneUserUngroupedUrls(state, liveTabs);

      if (migration.mutated || reconciled.mutated || prunedOverrides) {
        await this.stateStore.saveState(state);
      }
    });
  }

  processChangedTabs(tabIds: readonly number[]): Promise<void> {
    return this.enqueueExclusive(async () => {
      const [preferences, state, initialTabs, initialGroups] = await Promise.all([
        this.preferencesStore.loadPreferences(),
        this.stateStore.loadState(),
        this.browserAdapter.getTabs(),
        this.browserAdapter.getGroups(),
      ]);

      const migration = await this.migrateClassifierStateIfNeeded(
        state,
        initialTabs,
        initialGroups,
      );
      const liveTabs = migration.liveTabs;
      const liveGroups = migration.liveGroups;

      const reconciled = this.groupReconciler.reconcileWithBrowser(
        state,
        liveTabs,
        liveGroups,
        preferences,
      );
      let stateMutated =
        migration.mutated || reconciled.mutated || this.pruneUserUngroupedUrls(state, liveTabs);

      const targetIdSet = new Set(tabIds);
      const rawTargetTabs = liveTabs.filter((tab) => targetIdSet.has(tab.id));
      const { eligibleTabs: targetTabs, clearedAny } = this.filterAutoGroupEligibleTabs(
        rawTargetTabs,
        state,
        preferences,
      );
      if (clearedAny) {
        stateMutated = true;
      }
      let engineMutated = false;

      if (targetTabs.length > 0 && preferences.automaticGrouping) {
        const classifiedInputs = await this.classifyWithCache(targetTabs, state, preferences);
        const result = this.workspaceEngine.applyClassifiedTabs(
          classifiedInputs,
          state,
          preferences,
        );
        engineMutated = result.mutated;

        if (result.desiredGroupings.length > 0) {
          const [freshTabs, freshGroups] = await Promise.all([
            this.browserAdapter.getTabs(),
            this.browserAdapter.getGroups(),
          ]);
          this.groupReconciler.reconcileWithBrowser(state, freshTabs, freshGroups, preferences);
          await this.groupReconciler.applyDesiredGroupings(
            result.desiredGroupings,
            state,
            freshTabs,
            freshGroups,
          );
          engineMutated = true;
        }
      }

      if (stateMutated || engineMutated) {
        await this.stateStore.saveState(state);
      }
    });
  }

  reorganizeAllOpenTabs(options: { force?: boolean } = {}): Promise<void> {
    return this.enqueueExclusive(async () => {
      const [preferences, state, initialTabs, initialGroups] = await Promise.all([
        this.preferencesStore.loadPreferences(),
        this.stateStore.loadState(),
        this.browserAdapter.getTabs(),
        this.browserAdapter.getGroups(),
      ]);

      const migration = await this.migrateClassifierStateIfNeeded(
        state,
        initialTabs,
        initialGroups,
      );
      const liveTabs = migration.liveTabs;
      const liveGroups = migration.liveGroups;

      const reconciled = this.groupReconciler.reconcileWithBrowser(
        state,
        liveTabs,
        liveGroups,
        preferences,
      );
      const pruned = this.pruneUserUngroupedUrls(state, liveTabs);

      if (options.force === false && !preferences.automaticGrouping) {
        if (migration.mutated || reconciled.mutated || pruned) {
          await this.stateStore.saveState(state);
        }
        return;
      }

      const effectivePrefs: UserPreferences = {
        ...preferences,
        automaticGrouping: true,
      };
      const { eligibleTabs } = this.filterAutoGroupEligibleTabs(liveTabs, state, effectivePrefs);
      const classifiedInputs = await this.classifyWithCache(eligibleTabs, state, effectivePrefs);
      const result = this.workspaceEngine.applyClassifiedTabs(
        classifiedInputs,
        state,
        effectivePrefs,
      );

      if (result.desiredGroupings.length > 0) {
        const [freshTabs, freshGroups] = await Promise.all([
          this.browserAdapter.getTabs(),
          this.browserAdapter.getGroups(),
        ]);
        this.groupReconciler.reconcileWithBrowser(state, freshTabs, freshGroups, effectivePrefs);
        const syncRes = await this.groupReconciler.applyDesiredGroupings(
          result.desiredGroupings,
          state,
          freshTabs,
          freshGroups,
        );
        this.logger.info(
          `reorganize_complete tabs=${String(liveTabs.length)} desired=${String(result.desiredGroupings.length)} created=${String(syncRes.groupsCreated)} moved=${String(syncRes.tabsMoved)}`,
        );
      } else {
        this.logger.info(
          `reorganize_complete tabs=${String(liveTabs.length)} desired=0 created=0 moved=0`,
        );
      }

      await this.stateStore.saveState(state);
    });
  }

  renameWorkspace(workspaceId: string, newName: string): Promise<Workspace | null> {
    return this.enqueueExclusive(async () => {
      const state = await this.stateStore.loadState();
      const updated = this.workspaceManager.renameWorkspace(
        state,
        workspaceId,
        newName,
        this.now(),
      );
      if (!updated) {
        return null;
      }

      await this.groupReconciler.syncWorkspaceMetadataToChrome(
        workspaceId,
        updated.name,
        updated.color as TabGroupColor | undefined,
        state,
      );
      await this.stateStore.saveState(state);
      return updated;
    });
  }

  assignTabToWorkspace(
    tabId: number,
    options: { workspaceId?: string; newWorkspaceName?: string; category?: string },
  ): Promise<boolean> {
    return this.enqueueExclusive(async () => {
      const [state, liveTabs, liveGroups] = await Promise.all([
        this.stateStore.loadState(),
        this.browserAdapter.getTabs(),
        this.browserAdapter.getGroups(),
      ]);

      const tab = liveTabs.find((t) => t.id === tabId);
      if (!tab) {
        return false;
      }

      const timestamp = this.now();
      let workspaceId = options.workspaceId;

      if (!workspaceId && options.newWorkspaceName) {
        const created = this.workspaceManager.createWorkspace(
          state,
          {
            name: options.newWorkspaceName,
            category: options.category ?? 'Custom',
            manuallyManaged: true,
          },
          timestamp,
        );
        workspaceId = created.id;
      }

      if (!workspaceId) {
        return false;
      }

      const workspace = state.workspaces[workspaceId];
      if (!workspace) {
        return false;
      }

      const context = this.contextCollector.collect(tab);
      if (state.userUngroupedUrls) {
        Reflect.deleteProperty(state.userUngroupedUrls, tabId);
      }
      workspace.manuallyManaged = true;
      const assigned = this.workspaceManager.assignTab(
        state,
        {
          tabId,
          workspaceId,
          confidence: 1,
          source: 'manual',
          context,
        },
        timestamp,
      );

      if (!assigned) {
        return false;
      }

      this.workspaceManager.pruneEmptyAutoWorkspaces(state);

      await this.groupReconciler.applyDesiredGroupings(
        [
          {
            tabId,
            windowId: tab.windowId ?? -1,
            workspaceId: workspace.id,
            workspaceName: workspace.name,
            color: (workspace.color as TabGroupColor | undefined) ?? 'blue',
          },
        ],
        state,
        liveTabs,
        liveGroups,
      );

      await this.stateStore.saveState(state);
      return true;
    });
  }

  ungroupTab(tabId: number): Promise<boolean> {
    return this.enqueueExclusive(async () => {
      const [state, liveTabs] = await Promise.all([
        this.stateStore.loadState(),
        this.browserAdapter.getTabs(),
      ]);

      const tab = liveTabs.find((t) => t.id === tabId);
      if (tab && tab.existingGroupId !== undefined) {
        await this.browserAdapter.ungroupTabs([tabId]);
      }

      const timestamp = this.now();
      let changed = this.workspaceManager.unassignTab(state, tabId, timestamp);
      if (tab) {
        const ctx = this.contextCollector.collect(tab);
        if (ctx.supported) {
          state.userUngroupedUrls ??= {};
          state.userUngroupedUrls[tabId] = ctx.normalizedUrl;
          state.updatedAt = timestamp;
          changed = true;
        }
      }
      if (changed) {
        await this.stateStore.saveState(state);
      }
      return true;
    });
  }

  markTabManuallyUngrouped(tabId: number, rawUrl?: string): Promise<void> {
    return this.enqueueExclusive(async () => {
      const [state, liveTabs] = await Promise.all([
        this.stateStore.loadState(),
        this.browserAdapter.getTabs(),
      ]);

      const timestamp = this.now();
      let changed = this.workspaceManager.unassignTab(state, tabId, timestamp);
      const tab = liveTabs.find((t) => t.id === tabId);
      const targetUrl = rawUrl ?? tab?.url;

      if (targetUrl) {
        const ctx = this.contextCollector.collect(
          tab ?? {
            id: tabId,
            url: targetUrl,
            title: '',
            domain: '',
            pinned: false,
          },
        );
        if (ctx.supported) {
          state.userUngroupedUrls ??= {};
          state.userUngroupedUrls[tabId] = ctx.normalizedUrl;
          changed = true;
        }
      }

      if (changed) {
        state.updatedAt = timestamp;
        await this.stateStore.saveState(state);
      }
    });
  }

  handleGroupUpdated(group: BrowserGroup): Promise<void> {
    return this.enqueueExclusive(async () => {
      const state = await this.stateStore.loadState();
      const binding = state.groupBindings.find((b) => b.chromeGroupId === group.id);
      if (!binding) {
        return;
      }

      const workspace = state.workspaces[binding.workspaceId];
      if (!workspace) {
        return;
      }

      let changed = false;
      const timestamp = this.now();
      if (group.title && group.title !== workspace.name) {
        workspace.name = group.title;
        workspace.manuallyManaged = true;
        workspace.updatedAt = timestamp;
        binding.title = group.title;
        binding.updatedAt = timestamp;
        changed = true;
      }
      if (group.color !== binding.color) {
        workspace.color = group.color;
        binding.color = group.color;
        binding.updatedAt = timestamp;
        changed = true;
      }

      if (changed) {
        state.updatedAt = timestamp;
        await this.stateStore.saveState(state);
      }
    });
  }

  handleGroupRemoved(groupId: number): Promise<void> {
    return this.enqueueExclusive(async () => {
      const state = await this.stateStore.loadState();
      const removedBindings = state.groupBindings.filter((b) => b.chromeGroupId === groupId);
      if (removedBindings.length === 0) {
        return;
      }

      const timestamp = this.now();
      state.groupBindings = state.groupBindings.filter((b) => b.chromeGroupId !== groupId);
      for (const binding of removedBindings) {
        const ws = state.workspaces[binding.workspaceId];
        if (!ws) {
          continue;
        }
        // Clear auto-assignments tied to the deleted group so deleted groups are not resurrected
        for (const tabId of [...ws.tabIds]) {
          const assignment = state.assignments[tabId];
          if (assignment?.workspaceId === ws.id && assignment.source === 'auto') {
            this.workspaceManager.unassignTab(state, tabId, timestamp);
          }
        }
      }
      this.workspaceManager.pruneEmptyAutoWorkspaces(state);
      state.updatedAt = timestamp;
      await this.stateStore.saveState(state);
    });
  }

  updatePreferences(partial: Partial<UserPreferences>): Promise<UserPreferences> {
    return this.enqueueExclusive(async () => {
      const current = await this.preferencesStore.loadPreferences();
      const next: UserPreferences = {
        ...current,
        ...partial,
      };
      await this.preferencesStore.savePreferences(next);
      return next;
    });
  }

  clearWorkspaceData(): Promise<void> {
    return this.enqueueExclusive(async () => {
      this.contextCollector.clearCache();
      await this.stateStore.clearState();
      await this.stateStore.saveState(createEmptyWorkspaceState(this.now()));
    });
  }

  async getSnapshot(): Promise<CoordinatorSnapshot> {
    const [preferences, state, liveTabs, liveGroups] = await Promise.all([
      this.preferencesStore.loadPreferences(),
      this.stateStore.loadState(),
      this.browserAdapter.getTabs(),
      this.browserAdapter.getGroups(),
    ]);

    const reconciled = this.groupReconciler.reconcileWithBrowser(
      state,
      liveTabs,
      liveGroups,
      preferences,
    );
    if (reconciled.mutated) {
      await this.stateStore.saveState(state);
    }

    const assignments: Record<number, { workspaceId: string; source: 'auto' | 'manual' }> = {};
    for (const [idStr, assignment] of Object.entries(state.assignments)) {
      assignments[Number(idStr)] = {
        workspaceId: assignment.workspaceId,
        source: assignment.source,
      };
    }

    return {
      preferences,
      workspaces: Object.values(state.workspaces).sort((a, b) => b.updatedAt - a.updatedAt),
      tabs: liveTabs,
      assignments,
    };
  }

  private async classifyWithCache(
    tabs: readonly BrowserTab[],
    state: PersistedWorkspaceState,
    preferences: UserPreferences,
  ): Promise<ClassifiedTabInput[]> {
    const hints = this.workspaceEngine.getWorkspaceHints(state);
    const results: ClassifiedTabInput[] = [];
    const uncachedTabs: BrowserTab[] = [];
    const timestamp = this.now();

    for (const tab of tabs) {
      const context = this.contextCollector.collect(tab);
      if (!context.supported) {
        results.push({
          tab,
          context,
          classification: {
            category: 'Uncategorized',
            confidence: 0,
            source: 'rule',
            reason: 'Unsupported or restricted URL',
          },
        });
        continue;
      }

      const cacheKey = `${context.normalizedUrl}\u0000${context.normalizedTitle}`;
      const cached = state.classificationCache[cacheKey];
      if (cached && hints.length === 0 && cached.confidence >= preferences.minimumConfidence) {
        const classification: Classification = {
          category: cached.category,
          confidence: cached.confidence,
          source: 'rule',
          reason: cached.reason,
        };
        results.push({ tab, context, classification });
        continue;
      }

      // If rules alone are below confidence threshold, enrich with a safe visible page snippet
      // before running hybrid semantic classification (unless excluded or pinned).
      let enrichedTab = tab;
      const rulePreview = this.ruleClassifier.classifyContext(context, hints);
      const isYouTubeFeedPage =
        context.registrableDomain === 'youtube.com' && !context.normalizedUrl.includes('/watch');
      const shouldInspectSnippet =
        rulePreview.confidence < preferences.minimumConfidence &&
        !tab.pinned &&
        !isYouTubeFeedPage &&
        !isDomainExcluded(
          context.hostname,
          context.registrableDomain,
          preferences.excludedDomains,
        ) &&
        preferences.allowPageSnippetExtraction !== false &&
        !tab.pageSnippet &&
        this.browserAdapter.extractPageSnippet !== undefined;

      if (shouldInspectSnippet && this.browserAdapter.extractPageSnippet) {
        try {
          const snippet = await this.browserAdapter.extractPageSnippet(tab.id);
          if (snippet) {
            enrichedTab = { ...tab, pageSnippet: snippet };
          }
        } catch {
          // Ignore snippet extraction failures (e.g., closed or privileged tab)
        }
      }

      uncachedTabs.push(enrichedTab);
    }

    if (uncachedTabs.length > 0) {
      const classified = preferences.allowSemanticClassification
        ? await this.classificationService.classifyBatch(uncachedTabs, hints)
        : await Promise.all(
            uncachedTabs.map(async (t) => {
              const ctx = this.contextCollector.collect(t);
              const cls = await this.ruleClassifier.classify(t, {
                context: ctx,
                existingWorkspaces: hints,
              });
              return { tabId: t.id, context: ctx, classification: cls };
            }),
          );

      for (let i = 0; i < classified.length; i++) {
        const item = classified[i];
        const tab = uncachedTabs[i];
        if (!item || !tab) {
          continue;
        }
        results.push({
          tab,
          context: item.context,
          classification: item.classification,
        });

        if (item.context.supported) {
          const cacheKey = `${item.context.normalizedUrl}\u0000${item.context.normalizedTitle}`;
          state.classificationCache[cacheKey] = {
            key: cacheKey,
            category: item.classification.category,
            confidence: item.classification.confidence,
            reason: item.classification.reason,
            updatedAt: timestamp,
          };
        }
      }

      this.pruneClassificationCache(state);
    }

    return results;
  }

  private pruneClassificationCache(state: PersistedWorkspaceState): void {
    const entries = Object.values(state.classificationCache);
    if (entries.length <= MAX_PERSISTED_CACHE_ENTRIES) {
      return;
    }
    entries.sort((a, b) => b.updatedAt - a.updatedAt);
    const nextCache: PersistedWorkspaceState['classificationCache'] = {};
    for (const entry of entries.slice(0, MAX_PERSISTED_CACHE_ENTRIES)) {
      nextCache[entry.key] = entry;
    }
    state.classificationCache = nextCache;
  }

  private async migrateClassifierStateIfNeeded(
    state: PersistedWorkspaceState,
    liveTabs: readonly BrowserTab[],
    liveGroups: readonly BrowserGroup[],
  ): Promise<{
    mutated: boolean;
    liveTabs: readonly BrowserTab[];
    liveGroups: readonly BrowserGroup[];
  }> {
    if ((state.classifierVersion ?? 1) >= CURRENT_CLASSIFIER_VERSION) {
      return { mutated: false, liveTabs, liveGroups };
    }

    const timestamp = this.now();
    this.contextCollector.clearCache();
    state.classificationCache = {};

    const autoTabIdsToUngroup: number[] = [];
    const liveTabById = new Map(liveTabs.map((t) => [t.id, t]));

    for (const [tabIdStr, assignment] of Object.entries(state.assignments)) {
      if (assignment.source !== 'auto') {
        continue;
      }
      const tabId = Number(tabIdStr);
      const liveTab = liveTabById.get(tabId);
      if (liveTab && liveTab.existingGroupId !== undefined) {
        autoTabIdsToUngroup.push(tabId);
      }
      this.workspaceManager.unassignTab(state, tabId, timestamp);
    }

    for (const ws of Object.values(state.workspaces)) {
      if (!ws.manuallyManaged) {
        ws.domains = [];
        ws.keywords = [];
        ws.updatedAt = timestamp;
      }
    }

    this.workspaceManager.pruneEmptyAutoWorkspaces(state);
    state.groupBindings = state.groupBindings.filter((b) =>
      Boolean(state.workspaces[b.workspaceId]),
    );
    state.classifierVersion = CURRENT_CLASSIFIER_VERSION;
    state.updatedAt = timestamp;

    let refreshedTabs = liveTabs;
    let refreshedGroups = liveGroups;
    if (autoTabIdsToUngroup.length > 0) {
      try {
        await this.browserAdapter.ungroupTabs(autoTabIdsToUngroup);
        [refreshedTabs, refreshedGroups] = await Promise.all([
          this.browserAdapter.getTabs(),
          this.browserAdapter.getGroups(),
        ]);
      } catch {
        // Ignore if a tab closed mid-migration
      }
    }

    this.logger.info(
      `classifier_migrated toVersion=${String(CURRENT_CLASSIFIER_VERSION)} resetTabs=${String(autoTabIdsToUngroup.length)}`,
    );

    return { mutated: true, liveTabs: refreshedTabs, liveGroups: refreshedGroups };
  }

  private pruneUserUngroupedUrls(
    state: PersistedWorkspaceState,
    liveTabs: readonly BrowserTab[],
  ): boolean {
    if (!state.userUngroupedUrls) {
      return false;
    }
    const liveIds = new Set(liveTabs.map((t) => t.id));
    let mutated = false;
    for (const tabIdStr of Object.keys(state.userUngroupedUrls)) {
      const tabId = Number(tabIdStr);
      if (!liveIds.has(tabId)) {
        Reflect.deleteProperty(state.userUngroupedUrls, tabId);
        mutated = true;
      }
    }
    return mutated;
  }

  private filterAutoGroupEligibleTabs(
    tabs: readonly BrowserTab[],
    state: PersistedWorkspaceState,
    preferences: UserPreferences,
  ): { eligibleTabs: BrowserTab[]; clearedAny: boolean } {
    if (!state.userUngroupedUrls) {
      return { eligibleTabs: [...tabs], clearedAny: false };
    }

    const eligibleTabs: BrowserTab[] = [];
    let clearedAny = false;

    for (const tab of tabs) {
      const ungroupedUrl = state.userUngroupedUrls[tab.id];
      if (!ungroupedUrl) {
        eligibleTabs.push(tab);
        continue;
      }

      const ctx = this.contextCollector.collect(tab);
      if (ctx.supported && ctx.normalizedUrl === ungroupedUrl && preferences.preserveManualGroups) {
        continue;
      }

      Reflect.deleteProperty(state.userUngroupedUrls, tab.id);
      clearedAny = true;
      eligibleTabs.push(tab);
    }

    return { eligibleTabs, clearedAny };
  }
}
