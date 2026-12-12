import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createEmptyTabStateSnapshot,
  createEmptyWorkspaceState,
  DEFAULT_USER_PREFERENCES,
  extractRegistrableDomain,
  InitializationService,
  isRestrictedUrl,
  TabEventProcessor,
  WorkspaceCoordinator,
  type BrowserAdapter,
  type BrowserGroup,
  type BrowserTab,
  type CoreLogger,
  type GroupOptions,
  type PersistedWorkspaceState,
  type PreferencesStore,
  type TabStateSnapshot,
  type TabStateStore,
  type UserPreferences,
  type WorkspaceStateStore,
} from '../src/index.js';

/**
 * In-memory Chrome browser simulator implementing BrowserAdapter for Phase 8
 * end-to-end integration, restart, and scale testing.
 */
class FakeChromeSimulator implements BrowserAdapter {
  tabs = new Map<number, BrowserTab>();
  groups = new Map<number, BrowserGroup>();
  nextGroupId = 100;
  groupMutationCount = 0;
  tabMoveCount = 0;

  openTab(
    id: number,
    url: string,
    title: string,
    opts: { windowId?: number; pinned?: boolean; active?: boolean; groupId?: number } = {},
  ): BrowserTab {
    const restricted = isRestrictedUrl(url);
    const tab: BrowserTab = {
      id,
      windowId: opts.windowId ?? 1,
      url: restricted ? '' : url,
      title: restricted ? '' : title,
      domain: restricted ? '' : extractRegistrableDomain(url),
      pinned: opts.pinned ?? false,
      active: opts.active ?? false,
      restricted,
      ...(opts.groupId !== undefined ? { existingGroupId: opts.groupId } : {}),
    };
    this.tabs.set(id, tab);
    return tab;
  }

  closeTab(id: number): void {
    const tab = this.tabs.get(id);
    if (!tab) {
      return;
    }
    this.tabs.delete(id);
    if (tab.existingGroupId !== undefined) {
      const stillInGroup = Array.from(this.tabs.values()).some(
        (t) => t.existingGroupId === tab.existingGroupId,
      );
      if (!stillInGroup) {
        this.groups.delete(tab.existingGroupId);
      }
    }
  }

  deleteGroup(groupId: number): void {
    this.groups.delete(groupId);
    for (const tab of this.tabs.values()) {
      if (tab.existingGroupId === groupId) {
        Reflect.deleteProperty(tab, 'existingGroupId');
      }
    }
  }

  simulateBrowserRestart(): void {
    // Reassign new Chrome groupIds on session restore while keeping titles & colors
    const remapped = new Map<number, number>();
    const nextGroups = new Map<number, BrowserGroup>();
    this.nextGroupId += 500;
    for (const [oldId, group] of this.groups.entries()) {
      const newId = this.nextGroupId++;
      remapped.set(oldId, newId);
      nextGroups.set(newId, { ...group, id: newId });
    }
    this.groups = nextGroups;
    for (const tab of this.tabs.values()) {
      if (tab.existingGroupId !== undefined) {
        tab.existingGroupId = remapped.get(tab.existingGroupId);
      }
    }
  }

  getTabs(): Promise<BrowserTab[]> {
    return Promise.resolve(Array.from(this.tabs.values()).map((t) => ({ ...t })));
  }

  getTab(tabId: number): Promise<BrowserTab | null> {
    const t = this.tabs.get(tabId);
    return Promise.resolve(t ? { ...t } : null);
  }

  getCurrentWindowId(): Promise<number | null> {
    return Promise.resolve(1);
  }

  getGroups(): Promise<BrowserGroup[]> {
    return Promise.resolve(Array.from(this.groups.values()).map((g) => ({ ...g })));
  }

  getGroup(groupId: number): Promise<BrowserGroup | null> {
    const g = this.groups.get(groupId);
    return Promise.resolve(g ? { ...g } : null);
  }

  createGroup(tabIds: number[], options?: GroupOptions): Promise<number> {
    const windowIds = new Set(tabIds.map((id) => this.tabs.get(id)?.windowId));
    if (windowIds.size > 1) {
      return Promise.reject(new Error('Tabs cannot be grouped across different windows'));
    }
    const firstTab = this.tabs.get(tabIds[0] ?? -1);
    const windowId = firstTab?.windowId ?? 1;
    const id = this.nextGroupId++;
    this.groups.set(id, {
      id,
      windowId,
      title: options?.title ?? '',
      color: options?.color ?? 'blue',
      collapsed: options?.collapsed ?? false,
    });
    for (const tabId of tabIds) {
      const t = this.tabs.get(tabId);
      if (t) {
        t.existingGroupId = id;
      }
    }
    this.groupMutationCount++;
    this.tabMoveCount += tabIds.length;
    return Promise.resolve(id);
  }

  moveTabsToGroup(tabIds: number[], groupId: number): Promise<void> {
    const group = this.groups.get(groupId);
    if (!group) {
      return Promise.reject(new Error(`Missing group ${String(groupId)}`));
    }
    const affectedOldGroups = new Set<number>();
    for (const tabId of tabIds) {
      const t = this.tabs.get(tabId);
      if (t) {
        if (t.windowId !== group.windowId) {
          return Promise.reject(new Error('Cross-window move'));
        }
        if (t.existingGroupId !== undefined && t.existingGroupId !== groupId) {
          affectedOldGroups.add(t.existingGroupId);
        }
        t.existingGroupId = groupId;
      }
    }
    for (const oldGroupId of affectedOldGroups) {
      const stillOccupied = Array.from(this.tabs.values()).some(
        (t) => t.existingGroupId === oldGroupId,
      );
      if (!stillOccupied) {
        this.groups.delete(oldGroupId);
      }
    }
    this.tabMoveCount += tabIds.length;
    return Promise.resolve();
  }

  ungroupTabs(tabIds: number[]): Promise<void> {
    for (const tabId of tabIds) {
      const t = this.tabs.get(tabId);
      if (t) {
        Reflect.deleteProperty(t, 'existingGroupId');
      }
    }
    this.tabMoveCount += tabIds.length;
    return Promise.resolve();
  }

  updateGroup(groupId: number, options: GroupOptions): Promise<void> {
    const g = this.groups.get(groupId);
    if (g) {
      if (options.title !== undefined) {
        g.title = options.title;
      }
      if (options.color !== undefined) {
        g.color = options.color;
      }
      if (options.collapsed !== undefined) {
        g.collapsed = options.collapsed;
      }
    }
    this.groupMutationCount++;
    return Promise.resolve();
  }
}

function createMemoryPersistence() {
  let wsState: PersistedWorkspaceState = createEmptyWorkspaceState();
  let prefs: UserPreferences = { ...DEFAULT_USER_PREFERENCES, excludedDomains: [] };
  let tabSnap: TabStateSnapshot = createEmptyTabStateSnapshot();

  const workspaceStore: WorkspaceStateStore = {
    loadState: () => Promise.resolve(structuredClone(wsState)),
    saveState: (next) => {
      wsState = structuredClone(next);
      return Promise.resolve();
    },
    clearState: () => {
      wsState = createEmptyWorkspaceState();
      return Promise.resolve();
    },
  };

  const preferencesStore: PreferencesStore = {
    loadPreferences: () => Promise.resolve(structuredClone(prefs)),
    savePreferences: (next) => {
      prefs = structuredClone(next);
      return Promise.resolve();
    },
  };

  const tabStateStore: TabStateStore = {
    loadSnapshot: () => Promise.resolve(structuredClone(tabSnap)),
    saveSnapshot: (next) => {
      tabSnap = structuredClone(next);
      return Promise.resolve();
    },
  };

  return { workspaceStore, preferencesStore, tabStateStore };
}

function createSilentLogger(): CoreLogger {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
}

describe('Phase 8 Integration & Reliability Scenarios', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('handles scenarios 1-5: 10 single-topic tabs, 3-topic split, duplicate URLs, pinned, and restricted tabs', async () => {
    const sim = new FakeChromeSimulator();
    const persistence = createMemoryPersistence();
    const coordinator = new WorkspaceCoordinator(
      sim,
      persistence.workspaceStore,
      persistence.preferencesStore,
      createSilentLogger(),
    );

    // Scenario 1 + 4: 10 tabs about Development including duplicate URLs
    const devIds: number[] = [];
    for (let i = 1; i <= 10; i++) {
      const url =
        i % 2 === 0
          ? 'https://docs.stripe.com/payments/payment-intents'
          : `https://github.com/acme/service-${String(i)}`;
      sim.openTab(i, url, `Payment Service ${String(i)}`);
      devIds.push(i);
    }
    await coordinator.processChangedTabs(devIds);
    expect(sim.groups.size).toBe(1);

    // Scenario 2 + 3 + 5 + 14: 3 topics, same-domain context split, pinned, and restricted
    sim.openTab(11, 'https://www.youtube.com/watch?v=1', 'Chill Lofi Music Playlist');
    sim.openTab(12, 'https://www.linkedin.com/jobs/view/50', 'Staff Software Engineer Job');
    sim.openTab(13, 'https://dashboard.stripe.com/invoices', 'Stripe Billing Invoices');
    sim.openTab(14, 'https://github.com/pinned/repo', 'Pinned Repo', { pinned: true });
    sim.openTab(15, 'chrome://settings', 'Settings');
    await coordinator.processChangedTabs([11, 12, 13, 14, 15]);

    const groups = await sim.getGroups();
    expect(groups.map((g) => g.title).sort()).toEqual([
      'Career',
      'Development',
      'Entertainment',
      'Finance',
    ]);
    expect(sim.tabs.get(14)?.existingGroupId).toBeUndefined();
    expect(sim.tabs.get(15)?.existingGroupId).toBeUndefined();
  });

  it('handles scenarios 6-13: closures, group deletion, manual moves/renames, browser & SW restarts', async () => {
    const sim = new FakeChromeSimulator();
    const persistence = createMemoryPersistence();
    const logger = createSilentLogger();

    const coordinator1 = new WorkspaceCoordinator(
      sim,
      persistence.workspaceStore,
      persistence.preferencesStore,
      logger,
    );

    sim.openTab(1, 'https://github.com/acme/api', 'API Repo');
    sim.openTab(2, 'https://docs.stripe.com/payments', 'Stripe Docs');
    sim.openTab(3, 'https://www.coursera.org/learn/ml', 'ML Course');
    await coordinator1.processChangedTabs([1, 2, 3]);
    expect(sim.groups.size).toBe(2);

    // Scenario 7: close tab 2 inside Development group
    sim.closeTab(2);
    await coordinator1.reconcileOnStartup();
    const snapAfterClose = await coordinator1.getSnapshot();
    const devWs = snapAfterClose.workspaces.find((w) => w.category === 'Development');
    expect(devWs?.tabIds).toEqual([1]);

    // Scenario 10: user manually renames Chrome group
    const devGroup = Array.from(sim.groups.values()).find((g) => g.title === 'Development');
    expect(devGroup).toBeDefined();
    if (devGroup) {
      await sim.updateGroup(devGroup.id, { title: 'Backend Sprint' });
      await coordinator1.handleGroupUpdated({ ...devGroup, title: 'Backend Sprint' });
    }
    const renamedSnap = await coordinator1.getSnapshot();
    expect(
      renamedSnap.workspaces.some((w) => w.name === 'Backend Sprint' && w.manuallyManaged),
    ).toBe(true);

    // Scenario 9: manual assignment via popup preserves override even when tab navigates
    await coordinator1.assignTabToWorkspace(3, { workspaceId: devWs?.id });
    expect(sim.tabs.get(3)?.existingGroupId).toBe(devGroup?.id);

    // Scenario 11 & 12: Simulate Chrome restart (new groupIds) + new service worker Coordinator instance
    sim.simulateBrowserRestart();
    const coordinator2 = new WorkspaceCoordinator(
      sim,
      persistence.workspaceStore,
      persistence.preferencesStore,
      logger,
    );
    await coordinator2.reconcileOnStartup();

    // Open a new Development tab after restart — must attach to restored group, NOT create duplicate!
    sim.openTab(4, 'https://stackoverflow.com/questions/12/postgresql', 'PostgreSQL query');
    await coordinator2.processChangedTabs([4]);
    expect(sim.groups.size).toBe(1);

    // Scenario 8: delete entire group in Chrome -> must not resurrect deleted group
    const remainingGroupId = Array.from(sim.groups.keys())[0];
    if (remainingGroupId !== undefined) {
      sim.deleteGroup(remainingGroupId);
      await coordinator2.handleGroupRemoved(remainingGroupId);
    }
    await coordinator2.reconcileOnStartup();
    expect(sim.groups.size).toBe(0);

    // Scenario 13: disable automatic grouping -> new tabs are not grouped until re-enabled
    await coordinator2.updatePreferences({ automaticGrouping: false });
    sim.openTab(5, 'https://github.com/new/repo', 'New Repo');
    await coordinator2.processChangedTabs([5]);
    expect(sim.tabs.get(5)?.existingGroupId).toBeUndefined();
  });

  it('handles cross-window tabs safely without throwing and scales across 10, 30, 50, and 100 tabs', async () => {
    for (const tabCount of [10, 30, 50, 100]) {
      const sim = new FakeChromeSimulator();
      const persistence = createMemoryPersistence();
      const logger = createSilentLogger();

      const coordinator = new WorkspaceCoordinator(
        sim,
        persistence.workspaceStore,
        persistence.preferencesStore,
        logger,
      );
      const init = new InitializationService(sim, persistence.tabStateStore, logger);
      const processor = new TabEventProcessor(init, persistence.tabStateStore, logger, {
        debounceMs: 10,
        onBatchProcessed: async (res) => {
          if (res.upsertedTabIds.length > 0) {
            await coordinator.processChangedTabs(res.upsertedTabIds);
          }
        },
      });

      const urls = [
        ['https://github.com/org/repo', 'Payment Service Repo'],
        ['https://docs.stripe.com/payments', 'Stripe API Docs'],
        ['https://www.coursera.org/learn/algorithms', 'Algorithms Course'],
        ['https://www.youtube.com/watch?v=x', 'Chill Lofi Music'],
        ['https://www.amazon.com/dp/B01', 'Wireless Mouse - Add to Cart'],
      ] as const;

      const start = performance.now();
      for (let i = 1; i <= tabCount; i++) {
        const pair = urls[i % urls.length] ?? urls[0];
        const windowId = i % 2 === 0 ? 1 : 2; // Split across 2 Chrome windows!
        const tab = sim.openTab(i, `${pair[0]}?item=${String(i)}`, `${pair[1]} ${String(i)}`, {
          windowId,
        });
        processor.enqueue({ type: 'tab_created', tab, timestamp: i });
      }

      await processor.flushNow();
      const elapsedMs = performance.now() - start;

      // Verify zero cross-window errors, bounded latency, and clean per-window grouping
      expect(elapsedMs).toBeLessThan(2000);
      expect(sim.groups.size).toBeGreaterThan(0);
      expect(sim.groups.size).toBeLessThanOrEqual(8); // At most 4 categories * 2 windows
      for (const tab of sim.tabs.values()) {
        if (tab.existingGroupId !== undefined) {
          const group = sim.groups.get(tab.existingGroupId);
          expect(group?.windowId).toBe(tab.windowId);
        }
      }
    }
  });

  it('adopts pre-existing Chrome tab groups and merges new similar tabs + ungrouped assigned tabs into them', async () => {
    const sim = new FakeChromeSimulator();
    const persistence = createMemoryPersistence();
    const coordinator = new WorkspaceCoordinator(
      sim,
      persistence.workspaceStore,
      persistence.preferencesStore,
      createSilentLogger(),
    );

    // Pre-existing Chrome group "Courses" created outside TabMind's current state
    sim.groups.set(777, {
      id: 777,
      windowId: 1,
      title: 'Courses',
      color: 'cyan',
      collapsed: false,
    });
    sim.openTab(1, 'https://www.coursera.org/learn/algorithms', 'Algorithms', { groupId: 777 });
    // New ungrouped course tab + new ungrouped job tab
    sim.openTab(2, 'https://academy.amd.com/#:cs166340', 'AMD Academy');
    sim.openTab(
      3,
      'https://jobs.ashbyhq.com/workos/5e650527-d8dd-413a-9cfb-d7d68143274b',
      'WorkOS Role',
    );

    await coordinator.reorganizeAllOpenTabs();

    // Tab 2 must merge into existing Chrome group 777 ("Courses"), not create a duplicate group
    expect(sim.tabs.get(2)?.existingGroupId).toBe(777);
    // Tab 3 must create a new "Career" group
    const careerGroup = Array.from(sim.groups.values()).find((g) => g.title === 'Career');
    expect(careerGroup).toBeDefined();
    expect(sim.tabs.get(3)?.existingGroupId).toBe(careerGroup?.id);

    // Simulate a tab that is still assigned in state but ungrouped in Chrome -> must re-sync on reorganize
    sim.deleteGroup(careerGroup?.id ?? -1);
    await coordinator.reorganizeAllOpenTabs();
    expect(sim.tabs.get(3)?.existingGroupId).toBeDefined();
  });

  it('auto-migrates stale v1 cache/assignments on update and respects manual Chrome drag-out ungrouping', async () => {
    const sim = new FakeChromeSimulator();
    const persistence = createMemoryPersistence();
    const coordinator = new WorkspaceCoordinator(
      sim,
      persistence.workspaceStore,
      persistence.preferencesStore,
      createSilentLogger(),
    );

    // Seed stale v1 state where https://www.amd.com/en.html was wrongly cached/assigned to Career
    sim.groups.set(500, {
      id: 500,
      windowId: 1,
      title: 'Career',
      color: 'green',
      collapsed: false,
    });
    sim.openTab(1, 'https://bjitgroup.com/career', 'BJIT Career', { groupId: 500 });
    sim.openTab(2, 'https://www.amd.com/en.html', 'AMD | together we advance_AI', { groupId: 500 });

    await persistence.workspaceStore.saveState({
      schemaVersion: 1,
      classifierVersion: 1,
      workspaces: {
        ws_career: {
          id: 'ws_career',
          name: 'Career',
          category: 'Career',
          tabIds: [1, 2],
          keywords: ['amd', 'solutions', 'career'],
          domains: ['bjitgroup.com', 'amd.com'],
          createdAt: 10,
          updatedAt: 10,
          color: 'green',
          manuallyManaged: false,
        },
      },
      assignments: {
        1: {
          tabId: 1,
          workspaceId: 'ws_career',
          category: 'Career',
          confidence: 0.9,
          source: 'auto',
          assignedAt: 10,
          updatedAt: 10,
        },
        2: {
          tabId: 2,
          workspaceId: 'ws_career',
          category: 'Career',
          confidence: 0.88,
          source: 'auto',
          assignedAt: 10,
          updatedAt: 10,
        },
      },
      groupBindings: [
        {
          workspaceId: 'ws_career',
          windowId: 1,
          chromeGroupId: 500,
          title: 'Career',
          color: 'green',
          updatedAt: 10,
        },
      ],
      classificationCache: {
        'https://www.amd.com/en.html\u0000amd | together we advance_ai': {
          key: 'https://www.amd.com/en.html\u0000amd | together we advance_ai',
          category: 'Career',
          confidence: 0.9,
          updatedAt: 10,
        },
      },
      updatedAt: 10,
    });

    // Running reorganizeAllOpenTabs (e.g. via onInstalled update) heals state with zero manual steps
    await coordinator.reorganizeAllOpenTabs({ force: false });
    expect(sim.tabs.get(1)?.existingGroupId).toBeDefined();
    expect(sim.tabs.get(2)?.existingGroupId).toBeUndefined();

    // If user manually drags tab 1 out of its Chrome group, automatic processing must not snap it back
    const tab1 = sim.tabs.get(1);
    if (tab1) {
      Reflect.deleteProperty(tab1, 'existingGroupId');
    }
    await coordinator.markTabManuallyUngrouped(1, 'https://bjitgroup.com/career');
    await coordinator.processChangedTabs([1]);
    expect(sim.tabs.get(1)?.existingGroupId).toBeUndefined();

    // Navigating the same tab to a new URL resumes automatic grouping
    if (tab1) {
      tab1.url = 'https://github.com/acme/repo';
      tab1.title = 'acme/repo';
    }
    await coordinator.processChangedTabs([1]);
    expect(sim.tabs.get(1)?.existingGroupId).toBeDefined();
  });
});
