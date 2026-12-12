import { describe, expect, it } from 'vitest';
import {
  ContextCollector,
  createEmptyWorkspaceState,
  DEFAULT_USER_PREFERENCES,
  WorkspaceEngine,
  WorkspaceManager,
  type BrowserTab,
  type UserPreferences,
} from '../src/index.js';

function makeTab(
  id: number,
  url: string,
  title: string,
  overrides: Partial<BrowserTab> = {},
): BrowserTab {
  return {
    id,
    windowId: 1,
    url,
    title,
    domain: '',
    pinned: false,
    active: false,
    ...overrides,
  };
}

describe('WorkspaceEngine (Phase 4)', () => {
  it('consolidates GitHub, Stripe, Stack Overflow, and PostgreSQL into one Development workspace', async () => {
    let clock = 1000;
    const engine = new WorkspaceEngine({ now: () => ++clock });
    const state = createEmptyWorkspaceState(clock);

    const tabs: BrowserTab[] = [
      makeTab(1, 'https://github.com/acme/payment-service', 'acme/payment-service'),
      makeTab(2, 'https://docs.stripe.com/payments/payment-intents', 'Stripe PaymentIntent docs'),
      makeTab(
        3,
        'https://stackoverflow.com/questions/99/stripe-integration',
        'Stripe integration error',
      ),
      makeTab(
        4,
        'https://postgresql.org/docs/current/transaction-iso.html',
        'PostgreSQL Transaction Isolation',
      ),
      makeTab(5, 'https://www.youtube.com/watch?v=1', 'Chill Lofi Beats Music'),
      makeTab(6, 'https://www.linkedin.com/jobs/view/100', 'Backend Engineer Job Search'),
    ];

    const result = await engine.processTabs(tabs, state, DEFAULT_USER_PREFERENCES);
    expect(result.assignedTabIds).toHaveLength(6);

    const workspaces = Object.values(state.workspaces);
    expect(workspaces).toHaveLength(3);

    const devWs = workspaces.find((w) => w.category === 'Development');
    const entWs = workspaces.find((w) => w.category === 'Entertainment');
    const careerWs = workspaces.find((w) => w.category === 'Career');

    expect(devWs?.tabIds).toEqual([1, 2, 3, 4]);
    expect(entWs?.tabIds).toEqual([5]);
    expect(careerWs?.tabIds).toEqual([6]);
  });

  it('respects pinned tabs, excluded subdomains, disabled automation, and manual overrides', async () => {
    const engine = new WorkspaceEngine({ now: () => 500 });
    const manager = new WorkspaceManager();
    const state = createEmptyWorkspaceState(500);

    // Pre-create manual assignment for tab 3
    const manualWs = manager.createWorkspace(
      state,
      { name: 'My Custom Group', category: 'Custom', manuallyManaged: true },
      500,
    );
    manager.assignTab(
      state,
      { tabId: 3, workspaceId: manualWs.id, confidence: 1, source: 'manual' },
      500,
    );

    const prefs: UserPreferences = {
      ...DEFAULT_USER_PREFERENCES,
      excludedDomains: ['youtube.com'],
    };

    const tabs = [
      makeTab(1, 'https://github.com/org/repo', 'Pinned Repo', { pinned: true }),
      makeTab(2, 'https://music.youtube.com/watch?v=abc', 'Music Track'),
      makeTab(3, 'https://github.com/org/manual', 'Manually Assigned Repo'),
      makeTab(4, 'chrome://extensions', 'Extensions', { restricted: true }),
    ];

    const res = await engine.processTabs(tabs, state, prefs);
    expect(res.assignedTabIds).toEqual([]);
    expect(res.reassignedTabIds).toEqual([]);
    expect(state.assignments[3]?.workspaceId).toBe(manualWs.id);

    const disabledRes = await engine.processTabs(
      [makeTab(5, 'https://github.com/org/active', 'Active Repo')],
      state,
      { ...DEFAULT_USER_PREFERENCES, automaticGrouping: false },
    );
    expect(disabledRes.assignedTabIds).toEqual([]);
  });

  it('applies hysteresis stability before moving an already-assigned tab', () => {
    let clock = 1000;
    const collector = new ContextCollector({ now: () => clock });
    const engine = new WorkspaceEngine({ now: () => ++clock });
    const state = createEmptyWorkspaceState(clock);

    const tab = makeTab(10, 'https://github.com/org/repo', 'GitHub Repo');
    const devResult = engine.applyClassifiedTabs(
      [
        {
          tab,
          context: collector.collect(tab),
          classification: { category: 'Development', confidence: 0.9, source: 'rule' },
        },
      ],
      state,
      DEFAULT_USER_PREFERENCES,
    );
    expect(devResult.assignedTabIds).toEqual([10]);
    const initialWsId = state.assignments[10]?.workspaceId;

    // 1st shift observation (streak 1/2): must NOT move yet
    const shoppingTab = makeTab(10, 'https://www.amazon.com/dp/B09', 'Buy Keyboard');
    const shift1 = engine.applyClassifiedTabs(
      [
        {
          tab: shoppingTab,
          context: collector.collect(shoppingTab),
          classification: { category: 'Shopping', confidence: 0.99, source: 'rule' },
        },
      ],
      state,
      DEFAULT_USER_PREFERENCES,
    );
    expect(shift1.reassignedTabIds).toEqual([]);
    expect(state.assignments[10]?.workspaceId).toBe(initialWsId);
    expect(state.assignments[10]?.pendingReassignment?.streak).toBe(1);

    // 2nd consecutive strong observation (streak 2/2): confirms move
    const shift2 = engine.applyClassifiedTabs(
      [
        {
          tab: shoppingTab,
          context: collector.collect(shoppingTab),
          classification: { category: 'Shopping', confidence: 0.99, source: 'rule' },
        },
      ],
      state,
      DEFAULT_USER_PREFERENCES,
    );
    expect(shift2.reassignedTabIds).toEqual([10]);
    expect(state.assignments[10]?.workspaceId).not.toBe(initialWsId);
  });
});
