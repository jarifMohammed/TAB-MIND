import type { BrowserTab, UserPreferences } from '../domain/models.js';
import { INITIAL_CATEGORIES } from '../intelligence/categories.js';
import type { BrowserAdapter, BrowserGroup } from '../ports/browser-adapter.js';
import type { CoreLogger } from '../ports/logger.js';
import type { PersistedWorkspaceState, TabGroupColor, WorkspaceGroupBinding } from './types.js';
import type { DesiredTabGrouping } from './workspace-engine.js';
import { WorkspaceManager } from './workspace-manager.js';

function inferCategoryFromGroupTitle(title: string): string {
  const lower = title.trim().toLowerCase();
  if (lower === 'courses' || lower === 'course' || lower === 'learning') {
    return 'Education';
  }
  if (lower === 'careers' || lower === 'jobs') {
    return 'Career';
  }
  const matched = INITIAL_CATEGORIES.find((cat) => cat.toLowerCase() === lower);
  return matched ?? 'Custom';
}

export interface GroupSyncResult {
  groupsCreated: number;
  tabsMoved: number;
  groupsUpdated: number;
  bindingsReconciled: number;
}

/**
 * Synchronizes internal TabMind workspaces with native Chrome tab groups
 * while keeping internal workspace IDs (string) separate from Chrome group IDs (number).
 */
export class GroupReconciler {
  constructor(
    private readonly browserAdapter: BrowserAdapter,
    private readonly logger: CoreLogger,
    private readonly manager: WorkspaceManager = new WorkspaceManager(),
    private readonly now: () => number = () => Date.now(),
  ) {}

  /**
   * Reconciles stored workspace/group state with live Chrome tabs and tab groups
   * after browser restarts, service worker restarts, or manual user edits.
   */
  reconcileWithBrowser(
    state: PersistedWorkspaceState,
    liveTabs: readonly BrowserTab[],
    liveGroups: readonly BrowserGroup[],
    preferences: UserPreferences,
  ): { mutated: boolean; bindingsReconciled: number } {
    const timestamp = this.now();
    let mutated = false;
    let bindingsReconciled = 0;

    const liveTabMap = new Map<number, BrowserTab>();
    for (const tab of liveTabs) {
      liveTabMap.set(tab.id, tab);
    }

    const liveGroupMap = new Map<number, BrowserGroup>();
    for (const group of liveGroups) {
      liveGroupMap.set(group.id, group);
    }

    // 1. Prune closed tabs from assignments and workspaces
    for (const tabIdStr of Object.keys(state.assignments)) {
      const tabId = Number(tabIdStr);
      if (!liveTabMap.has(tabId)) {
        if (this.manager.unassignTab(state, tabId, timestamp)) {
          mutated = true;
        }
      }
    }

    for (const workspace of Object.values(state.workspaces)) {
      const surviving = workspace.tabIds.filter((id) => liveTabMap.has(id));
      if (surviving.length !== workspace.tabIds.length) {
        workspace.tabIds = surviving;
        workspace.updatedAt = timestamp;
        mutated = true;
      }
    }

    // 2. Reconcile workspace-to-Chrome-group bindings (handle restarts & manual renames/deletes)
    const survivingBindings: WorkspaceGroupBinding[] = [];
    for (const binding of state.groupBindings) {
      const workspace = state.workspaces[binding.workspaceId];
      if (!workspace) {
        mutated = true;
        continue;
      }

      const exactGroup = liveGroupMap.get(binding.chromeGroupId);
      if (exactGroup && exactGroup.windowId === binding.windowId) {
        if (exactGroup.title && exactGroup.title !== binding.title) {
          workspace.name = exactGroup.title;
          workspace.manuallyManaged = true;
          workspace.updatedAt = timestamp;
          binding.title = exactGroup.title;
          binding.color = exactGroup.color;
          binding.updatedAt = timestamp;
          mutated = true;
          bindingsReconciled++;
        } else if (exactGroup.color !== binding.color) {
          workspace.color = exactGroup.color;
          binding.color = exactGroup.color;
          binding.updatedAt = timestamp;
          mutated = true;
        }
        survivingBindings.push(binding);
        continue;
      }

      // After browser restart, Chrome assigns new groupIds; match by window + title
      const restoredGroup = liveGroups.find(
        (g) =>
          g.windowId === binding.windowId &&
          g.title.trim().toLowerCase() === binding.title.trim().toLowerCase(),
      );

      if (restoredGroup) {
        binding.chromeGroupId = restoredGroup.id;
        binding.color = restoredGroup.color;
        binding.updatedAt = timestamp;
        survivingBindings.push(binding);
        mutated = true;
        bindingsReconciled++;
        continue;
      }

      // Group no longer exists in Chrome (deleted/ungrouped by user)
      mutated = true;
      bindingsReconciled++;
    }

    if (survivingBindings.length !== state.groupBindings.length) {
      state.groupBindings = survivingBindings;
      mutated = true;
    }

    // 3. Adopt pre-existing Chrome tab groups not yet bound in state so new tabs merge into them
    const boundChromeGroupIds = new Set(state.groupBindings.map((b) => b.chromeGroupId));
    for (const liveGroup of liveGroups) {
      if (boundChromeGroupIds.has(liveGroup.id)) {
        continue;
      }

      const trimmedTitle = liveGroup.title.trim();
      if (!trimmedTitle) {
        continue;
      }

      const memberTabs = liveTabs.filter((t) => t.existingGroupId === liveGroup.id);
      if (memberTabs.length === 0) {
        continue;
      }

      const existingWorkspace = Object.values(state.workspaces).find(
        (w) => w.name.trim().toLowerCase() === trimmedTitle.toLowerCase(),
      );

      const workspace =
        existingWorkspace ??
        this.manager.createWorkspace(
          state,
          {
            name: trimmedTitle,
            category: inferCategoryFromGroupTitle(trimmedTitle),
            color: liveGroup.color,
            manuallyManaged: false,
            domains: memberTabs.map((t) => t.domain).filter((d) => d.length > 0),
          },
          timestamp,
        );

      this.upsertBinding(state, {
        workspaceId: workspace.id,
        windowId: liveGroup.windowId,
        chromeGroupId: liveGroup.id,
        title: trimmedTitle,
        color: liveGroup.color,
        updatedAt: timestamp,
      });
      boundChromeGroupIds.add(liveGroup.id);
      mutated = true;
      bindingsReconciled++;
    }

    // 4. Detect manual tab moves across Chrome groups
    const groupToWorkspace = new Map<number, string>();
    for (const binding of state.groupBindings) {
      groupToWorkspace.set(binding.chromeGroupId, binding.workspaceId);
    }

    if (preferences.preserveManualGroups) {
      for (const tab of liveTabs) {
        if (tab.existingGroupId === undefined) {
          continue;
        }
        const boundWorkspaceId = groupToWorkspace.get(tab.existingGroupId);
        const currentAssignment = state.assignments[tab.id];

        if (boundWorkspaceId) {
          if (!currentAssignment || currentAssignment.workspaceId !== boundWorkspaceId) {
            this.manager.assignTab(
              state,
              {
                tabId: tab.id,
                workspaceId: boundWorkspaceId,
                confidence: 1,
                source: 'manual',
              },
              timestamp,
            );
            mutated = true;
          }
        } else if (currentAssignment && currentAssignment.source === 'auto') {
          // User moved this tab into their own unmanaged Chrome group; do not fight them
          this.manager.unassignTab(state, tab.id, timestamp);
          mutated = true;
        }
      }
    }

    if (mutated) {
      this.manager.pruneEmptyAutoWorkspaces(state);
      state.updatedAt = timestamp;
    }

    return { mutated, bindingsReconciled };
  }

  /**
   * Applies desired workspace groupings to Chrome tab groups, scoped per window
   * so cross-window grouping errors cannot occur and duplicate groups are avoided.
   */
  async applyDesiredGroupings(
    desiredGroupings: readonly DesiredTabGrouping[],
    state: PersistedWorkspaceState,
    liveTabs: readonly BrowserTab[],
    liveGroups: readonly BrowserGroup[],
  ): Promise<GroupSyncResult> {
    const timestamp = this.now();
    let groupsCreated = 0;
    let tabsMoved = 0;
    let groupsUpdated = 0;

    if (desiredGroupings.length === 0) {
      return { groupsCreated, tabsMoved, groupsUpdated, bindingsReconciled: 0 };
    }

    const liveTabMap = new Map<number, BrowserTab>();
    for (const tab of liveTabs) {
      liveTabMap.set(tab.id, tab);
    }

    const liveGroupMap = new Map<number, BrowserGroup>();
    for (const group of liveGroups) {
      liveGroupMap.set(group.id, group);
    }

    // Group desired tabs by (workspaceId, windowId) because Chrome tab groups are window-scoped
    const buckets = new Map<
      string,
      {
        workspaceId: string;
        windowId: number;
        title: string;
        color: TabGroupColor;
        tabIds: number[];
      }
    >();

    for (const item of desiredGroupings) {
      const liveTab = liveTabMap.get(item.tabId);
      const effectiveWindowId = liveTab?.windowId ?? item.windowId;
      if (effectiveWindowId < 0 || !liveTab) {
        continue;
      }

      const key = `${item.workspaceId}:${String(effectiveWindowId)}`;
      const existingBucket = buckets.get(key);
      if (existingBucket) {
        if (!existingBucket.tabIds.includes(item.tabId)) {
          existingBucket.tabIds.push(item.tabId);
        }
      } else {
        buckets.set(key, {
          workspaceId: item.workspaceId,
          windowId: effectiveWindowId,
          title: item.workspaceName,
          color: item.color,
          tabIds: [item.tabId],
        });
      }
    }

    for (const bucket of buckets.values()) {
      const existingBinding = state.groupBindings.find(
        (b) => b.workspaceId === bucket.workspaceId && b.windowId === bucket.windowId,
      );

      let targetChromeGroupId: number | null = null;
      if (existingBinding && liveGroupMap.has(existingBinding.chromeGroupId)) {
        targetChromeGroupId = existingBinding.chromeGroupId;
      } else {
        // Fallback match by title in the same window to prevent duplicate groups
        const matchingLiveGroup = liveGroups.find(
          (g) =>
            g.windowId === bucket.windowId &&
            g.title.trim().toLowerCase() === bucket.title.trim().toLowerCase(),
        );
        if (matchingLiveGroup) {
          targetChromeGroupId = matchingLiveGroup.id;
          this.upsertBinding(state, {
            workspaceId: bucket.workspaceId,
            windowId: bucket.windowId,
            chromeGroupId: matchingLiveGroup.id,
            title: bucket.title,
            color: bucket.color,
            updatedAt: timestamp,
          });
        }
      }

      if (targetChromeGroupId !== null) {
        const tabsNeedingMove = bucket.tabIds.filter(
          (id) => liveTabMap.get(id)?.existingGroupId !== targetChromeGroupId,
        );
        if (tabsNeedingMove.length > 0) {
          try {
            await this.browserAdapter.moveTabsToGroup(tabsNeedingMove, targetChromeGroupId);
            tabsMoved += tabsNeedingMove.length;
          } catch {
            // Group may have vanished while async classification was running; recreate safely
            state.groupBindings = state.groupBindings.filter(
              (b) => b.chromeGroupId !== targetChromeGroupId,
            );
            const fallbackCreated = await this.safeCreateGroup(
              bucket.tabIds,
              bucket.windowId,
              bucket.title,
              bucket.color,
            );
            if (fallbackCreated !== null) {
              groupsCreated++;
              tabsMoved += bucket.tabIds.length;
              this.upsertBinding(state, {
                workspaceId: bucket.workspaceId,
                windowId: bucket.windowId,
                chromeGroupId: fallbackCreated,
                title: bucket.title,
                color: bucket.color,
                updatedAt: timestamp,
              });
            }
            continue;
          }
        }

        const liveGroup = liveGroupMap.get(targetChromeGroupId);
        const workspace = state.workspaces[bucket.workspaceId];
        if (
          liveGroup &&
          workspace &&
          !workspace.manuallyManaged &&
          (liveGroup.title !== bucket.title || liveGroup.color !== bucket.color)
        ) {
          try {
            await this.browserAdapter.updateGroup(targetChromeGroupId, {
              title: bucket.title,
              color: bucket.color,
            });
            groupsUpdated++;
          } catch {
            // Ignore if group was deleted concurrently
          }
        }
      } else {
        const newGroupId = await this.safeCreateGroup(
          bucket.tabIds,
          bucket.windowId,
          bucket.title,
          bucket.color,
        );
        if (newGroupId !== null) {
          groupsCreated++;
          tabsMoved += bucket.tabIds.length;

          this.upsertBinding(state, {
            workspaceId: bucket.workspaceId,
            windowId: bucket.windowId,
            chromeGroupId: newGroupId,
            title: bucket.title,
            color: bucket.color,
            updatedAt: timestamp,
          });
        }
      }
    }

    if (groupsCreated > 0 || tabsMoved > 0 || groupsUpdated > 0) {
      this.logger.info(
        `group_sync created=${String(groupsCreated)} moved=${String(tabsMoved)} updated=${String(groupsUpdated)}`,
      );
    }

    return {
      groupsCreated,
      tabsMoved,
      groupsUpdated,
      bindingsReconciled: 0,
    };
  }

  async syncWorkspaceMetadataToChrome(
    workspaceId: string,
    title: string,
    color: TabGroupColor | undefined,
    state: PersistedWorkspaceState,
  ): Promise<void> {
    const bindings = state.groupBindings.filter((b) => b.workspaceId === workspaceId);
    for (const binding of bindings) {
      const live = await this.browserAdapter.getGroup(binding.chromeGroupId);
      if (!live) {
        continue;
      }
      await this.browserAdapter.updateGroup(binding.chromeGroupId, {
        title,
        ...(color ? { color } : {}),
      });
      binding.title = title;
      if (color) {
        binding.color = color;
      }
      binding.updatedAt = this.now();
    }
  }

  private async safeCreateGroup(
    tabIds: readonly number[],
    windowId: number,
    title: string,
    color: TabGroupColor,
  ): Promise<number | null> {
    if (tabIds.length === 0) {
      return null;
    }

    try {
      return await this.browserAdapter.createGroup([...tabIds], {
        title,
        color,
        windowId,
      });
    } catch {
      // Filter to surviving tabs in the same window in case a tab closed concurrently
      const surviving: number[] = [];
      for (const id of tabIds) {
        const live = await this.browserAdapter.getTab(id);
        if (live && live.windowId === windowId) {
          surviving.push(id);
        }
      }
      if (surviving.length === 0) {
        return null;
      }
      try {
        return await this.browserAdapter.createGroup(surviving, {
          title,
          color,
          windowId,
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unknown createGroup error';
        this.logger.warn(`group_create_skipped error=${msg}`);
        return null;
      }
    }
  }

  private upsertBinding(state: PersistedWorkspaceState, next: WorkspaceGroupBinding): void {
    const idx = state.groupBindings.findIndex(
      (b) => b.workspaceId === next.workspaceId && b.windowId === next.windowId,
    );
    if (idx >= 0) {
      state.groupBindings[idx] = next;
    } else {
      state.groupBindings.push(next);
    }
    state.updatedAt = next.updatedAt;
  }
}
