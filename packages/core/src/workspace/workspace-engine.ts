import type { TabContext } from '../domain/context.js';
import type { BrowserTab, Classification, UserPreferences, Workspace } from '../domain/models.js';
import { CLASSIFICATION_CATEGORIES } from '../intelligence/categories.js';
import type { WorkspaceContextHint } from '../intelligence/classifier.js';
import { ClassificationService } from '../intelligence/classification-service.js';
import { GroupingPolicy, isDomainExcluded } from './grouping-policy.js';
import type { PersistedWorkspaceState, TabGroupColor } from './types.js';
import { WorkspaceManager } from './workspace-manager.js';
import { WorkspaceMatcher } from './workspace-matcher.js';

const DEFAULT_WORKSPACE_NAMES: Record<string, string> = {
  [CLASSIFICATION_CATEGORIES.EDUCATION]: 'Courses',
};

export function resolveDefaultWorkspaceName(category: string): string {
  return DEFAULT_WORKSPACE_NAMES[category] ?? category;
}

export interface ClassifiedTabInput {
  tab: BrowserTab;
  context: TabContext;
  classification: Classification;
}

export interface DesiredTabGrouping {
  tabId: number;
  windowId: number;
  workspaceId: string;
  workspaceName: string;
  color: TabGroupColor;
}

export interface WorkspaceProcessResult {
  assignedTabIds: number[];
  reassignedTabIds: number[];
  skippedTabIds: number[];
  desiredGroupings: DesiredTabGrouping[];
  mutated: boolean;
}

export interface WorkspaceEngineOptions {
  classificationService?: ClassificationService;
  matcher?: WorkspaceMatcher;
  policy?: GroupingPolicy;
  manager?: WorkspaceManager;
  now?: () => number;
}

/**
 * Converts classification outputs into stable workspace assignments
 * using GroupingPolicy, WorkspaceMatcher, and WorkspaceManager.
 */
export class WorkspaceEngine {
  private readonly classificationService: ClassificationService;
  private readonly matcher: WorkspaceMatcher;
  private readonly policy: GroupingPolicy;
  private readonly manager: WorkspaceManager;
  private readonly now: () => number;

  constructor(options: WorkspaceEngineOptions = {}) {
    this.classificationService = options.classificationService ?? new ClassificationService();
    this.matcher = options.matcher ?? new WorkspaceMatcher();
    this.policy = options.policy ?? new GroupingPolicy();
    this.manager = options.manager ?? new WorkspaceManager();
    this.now = options.now ?? (() => Date.now());
  }

  getWorkspaceHints(state: PersistedWorkspaceState): WorkspaceContextHint[] {
    return Object.values(state.workspaces).map((ws) => ({
      id: ws.id,
      name: ws.name,
      category: ws.category,
      keywords: ws.keywords ?? [],
      domains: ws.domains ?? [],
    }));
  }

  async processTabs(
    tabs: readonly BrowserTab[],
    state: PersistedWorkspaceState,
    preferences: UserPreferences,
  ): Promise<WorkspaceProcessResult> {
    const hints = this.getWorkspaceHints(state);
    const classifiedItems = await this.classificationService.classifyBatch(tabs, hints);

    const inputs: ClassifiedTabInput[] = [];
    for (let idx = 0; idx < classifiedItems.length; idx++) {
      const item = classifiedItems[idx];
      const tab = tabs[idx];
      if (!item || !tab) {
        continue;
      }
      inputs.push({
        tab,
        context: item.context,
        classification: item.classification,
      });
    }

    return this.applyClassifiedTabs(inputs, state, preferences);
  }

  applyClassifiedTabs(
    inputs: readonly ClassifiedTabInput[],
    state: PersistedWorkspaceState,
    preferences: UserPreferences,
  ): WorkspaceProcessResult {
    const timestamp = this.now();
    const assignedTabIds: number[] = [];
    const reassignedTabIds: number[] = [];
    const skippedTabIds: number[] = [];
    const desiredGroupings: DesiredTabGrouping[] = [];
    let mutated = false;

    for (const { tab, context, classification } of inputs) {
      const existingAssignment = state.assignments[tab.id];
      const existingWorkspace = existingAssignment
        ? state.workspaces[existingAssignment.workspaceId]
        : undefined;

      const allWorkspaces = Object.values(state.workspaces);
      const match = this.matcher.findMatch(context, classification, allWorkspaces);
      const targetWorkspace = match?.workspace;

      const evaluation = this.policy.evaluate(
        context,
        classification,
        preferences,
        existingAssignment,
        targetWorkspace,
        existingWorkspace,
      );

      if (!evaluation.allowed) {
        // Inherit opener tab's workspace only for completely uncategorized child pages
        // (e.g. an Airtable job application form), never overriding tabs with their own platform identity.
        const canInheritFromOpener =
          preferences.automaticGrouping &&
          context.supported &&
          !context.pinned &&
          !isDomainExcluded(
            context.hostname,
            context.registrableDomain,
            preferences.excludedDomains,
          ) &&
          !existingAssignment &&
          classification.category === CLASSIFICATION_CATEGORIES.UNCATEGORIZED &&
          classification.confidence === 0 &&
          tab.openerTabId !== undefined;

        if (canInheritFromOpener && tab.openerTabId !== undefined) {
          const openerAssignment = state.assignments[tab.openerTabId];
          const openerWorkspace = openerAssignment
            ? state.workspaces[openerAssignment.workspaceId]
            : undefined;

          if (openerWorkspace) {
            const didInherit = this.manager.assignTab(
              state,
              {
                tabId: tab.id,
                workspaceId: openerWorkspace.id,
                confidence: 0.85,
                source: 'auto',
                context,
              },
              timestamp,
            );
            if (didInherit) {
              mutated = true;
              assignedTabIds.push(tab.id);
              desiredGroupings.push({
                tabId: tab.id,
                windowId: tab.windowId ?? -1,
                workspaceId: openerWorkspace.id,
                workspaceName: openerWorkspace.name,
                color: (openerWorkspace.color as TabGroupColor | undefined) ?? 'blue',
              });
              continue;
            }
          }
        }

        // If tab is already assigned in state but currently ungrouped (or missing binding) in Chrome,
        // ensure GroupReconciler places it into its workspace's Chrome tab group.
        if (
          evaluation.action === 'keep' &&
          existingAssignment &&
          existingWorkspace &&
          context.supported &&
          !context.pinned &&
          !isDomainExcluded(
            context.hostname,
            context.registrableDomain,
            preferences.excludedDomains,
          )
        ) {
          const windowId = tab.windowId ?? -1;
          const binding = state.groupBindings.find(
            (b) => b.workspaceId === existingWorkspace.id && b.windowId === windowId,
          );
          const needsChromeSync =
            tab.existingGroupId === undefined ||
            (binding !== undefined &&
              existingAssignment.source === 'auto' &&
              tab.existingGroupId !== binding.chromeGroupId);

          if (needsChromeSync) {
            desiredGroupings.push({
              tabId: tab.id,
              windowId,
              workspaceId: existingWorkspace.id,
              workspaceName: existingWorkspace.name,
              color: (existingWorkspace.color as TabGroupColor | undefined) ?? 'blue',
            });
          }
        }

        if (existingAssignment && evaluation.nextStreak !== undefined) {
          existingAssignment.pendingReassignment = {
            targetWorkspaceId: targetWorkspace?.id ?? '',
            category: classification.category,
            confidence: classification.confidence,
            streak: evaluation.nextStreak,
            firstSeenAt: existingAssignment.pendingReassignment?.firstSeenAt ?? timestamp,
          };
          existingAssignment.updatedAt = timestamp;
          mutated = true;
        } else if (existingAssignment?.pendingReassignment && evaluation.action === 'keep') {
          // Clear pending reassignment streak when tab stabilizes back on existing workspace
          if (
            targetWorkspace &&
            existingAssignment.pendingReassignment.targetWorkspaceId !== targetWorkspace.id &&
            existingAssignment.workspaceId === targetWorkspace.id
          ) {
            Reflect.deleteProperty(existingAssignment, 'pendingReassignment');
            mutated = true;
          }
        }

        skippedTabIds.push(tab.id);
        continue;
      }

      const resolvedWorkspace: Workspace =
        targetWorkspace ??
        this.manager.createWorkspace(
          state,
          {
            name: resolveDefaultWorkspaceName(classification.category),
            category: classification.category,
            keywords: context.keywords,
            domains: context.registrableDomain ? [context.registrableDomain] : [],
          },
          timestamp,
        );

      const didAssign = this.manager.assignTab(
        state,
        {
          tabId: tab.id,
          workspaceId: resolvedWorkspace.id,
          confidence: classification.confidence,
          source: 'auto',
          context,
        },
        timestamp,
      );

      if (didAssign) {
        mutated = true;
        if (evaluation.action === 'reassign') {
          reassignedTabIds.push(tab.id);
        } else {
          assignedTabIds.push(tab.id);
        }

        desiredGroupings.push({
          tabId: tab.id,
          windowId: tab.windowId ?? -1,
          workspaceId: resolvedWorkspace.id,
          workspaceName: resolvedWorkspace.name,
          color: (resolvedWorkspace.color as TabGroupColor | undefined) ?? 'blue',
        });
      }
    }

    if (mutated) {
      this.manager.pruneEmptyAutoWorkspaces(state);
      state.updatedAt = timestamp;
    }

    return {
      assignedTabIds,
      reassignedTabIds,
      skippedTabIds,
      desiredGroupings,
      mutated,
    };
  }

  reconcileClosedTabs(state: PersistedWorkspaceState, liveTabIds: ReadonlySet<number>): boolean {
    const timestamp = this.now();
    let changed = false;

    for (const tabIdStr of Object.keys(state.assignments)) {
      const tabId = Number(tabIdStr);
      if (!liveTabIds.has(tabId)) {
        if (this.manager.unassignTab(state, tabId, timestamp)) {
          changed = true;
        }
      }
    }

    for (const workspace of Object.values(state.workspaces)) {
      const filtered = workspace.tabIds.filter((id) => liveTabIds.has(id));
      if (filtered.length !== workspace.tabIds.length) {
        workspace.tabIds = filtered;
        workspace.updatedAt = timestamp;
        changed = true;
      }
    }

    if (changed) {
      this.manager.pruneEmptyAutoWorkspaces(state);
      state.updatedAt = timestamp;
    }

    return changed;
  }
}
