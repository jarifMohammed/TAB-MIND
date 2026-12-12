import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChromeBrowserAdapter } from '../src/browser/chrome-adapter.js';
import { mapChromeTabToBrowserTab } from '../src/browser/chrome-tabs.js';

function makeChromeTab(overrides: Partial<chrome.tabs.Tab> = {}): chrome.tabs.Tab {
  return {
    id: 1,
    index: 0,
    windowId: 10,
    highlighted: false,
    active: false,
    pinned: false,
    incognito: false,
    discarded: false,
    autoDiscardable: true,
    groupId: -1,
    frozen: false,
    ...overrides,
  } as chrome.tabs.Tab;
}

describe('mapChromeTabToBrowserTab', () => {
  it('maps a standard HTTP/HTTPS tab with groupId and lastAccessed', () => {
    const mapped = mapChromeTabToBrowserTab(
      makeChromeTab({
        id: 42,
        windowId: 7,
        url: 'https://docs.stripe.com/payments',
        title: 'Stripe Payments',
        pinned: true,
        active: true,
        groupId: 99,
        lastAccessed: 1700000000,
      }),
    );

    expect(mapped).toEqual({
      id: 42,
      windowId: 7,
      url: 'https://docs.stripe.com/payments',
      title: 'Stripe Payments',
      domain: 'stripe.com',
      pinned: true,
      active: true,
      restricted: false,
      existingGroupId: 99,
      lastAccessed: 1700000000,
    });
  });

  it('uses pendingUrl when url is not yet populated', () => {
    const mapped = mapChromeTabToBrowserTab(
      makeChromeTab({
        id: 5,
        pendingUrl: 'https://github.com/trending',
        title: '',
      }),
    );

    expect(mapped?.url).toBe('https://github.com/trending');
    expect(mapped?.domain).toBe('github.com');
    expect(mapped?.restricted).toBe(false);
  });

  it('sanitizes restricted URLs and missing URLs without throwing', () => {
    const chromeUrlTab = mapChromeTabToBrowserTab(
      makeChromeTab({
        id: 8,
        url: 'chrome://extensions',
        title: 'Extensions',
      }),
    );
    expect(chromeUrlTab?.restricted).toBe(true);
    expect(chromeUrlTab?.url).toBe('');
    expect(chromeUrlTab?.title).toBe('');
    expect(chromeUrlTab?.domain).toBe('');

    const missingUrlTab = mapChromeTabToBrowserTab(makeChromeTab({ id: 9 }));
    expect(missingUrlTab?.restricted).toBe(true);
    expect(missingUrlTab?.url).toBe('');
  });

  it('returns null for tabs without a valid numeric id', () => {
    expect(mapChromeTabToBrowserTab(makeChromeTab({ id: undefined }))).toBeNull();
    expect(mapChromeTabToBrowserTab(makeChromeTab({ id: -1 }))).toBeNull();
  });
});

describe('ChromeBrowserAdapter', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('queries tabs, handles missing tab lookups, and resolves current window id', async () => {
    const queryMock = vi
      .fn()
      .mockResolvedValueOnce([
        makeChromeTab({ id: 1, windowId: 12, url: 'https://github.com', title: 'GitHub' }),
        makeChromeTab({ id: undefined, url: 'https://ignored.com' }),
      ])
      .mockResolvedValueOnce([makeChromeTab({ id: 1, windowId: 12, active: true })]);

    const getMock = vi
      .fn()
      .mockResolvedValueOnce(
        makeChromeTab({ id: 1, windowId: 12, url: 'https://github.com', title: 'GitHub' }),
      )
      .mockRejectedValueOnce(new Error('No tab with id: 999'));

    vi.stubGlobal('chrome', {
      tabs: {
        query: queryMock,
        get: getMock,
      },
    });

    const adapter = new ChromeBrowserAdapter();

    const tabs = await adapter.getTabs();
    expect(tabs).toHaveLength(1);
    expect(tabs[0]?.id).toBe(1);

    const found = await adapter.getTab(1);
    expect(found?.domain).toBe('github.com');

    const missing = await adapter.getTab(999);
    expect(missing).toBeNull();

    const windowId = await adapter.getCurrentWindowId();
    expect(windowId).toBe(12);
  });

  it('creates, updates, queries, moves, and ungroups Chrome tab groups with echo suppression', async () => {
    const groupMock = vi.fn().mockResolvedValue(55);
    const ungroupMock = vi.fn().mockResolvedValue(undefined);
    const tabsGetMock = vi.fn().mockResolvedValue(makeChromeTab({ id: 1, windowId: 10 }));
    const tabGroupsQueryMock = vi
      .fn()
      .mockResolvedValue([
        { id: 55, windowId: 10, title: 'Development', color: 'blue', collapsed: false },
      ]);
    const tabGroupsGetMock = vi
      .fn()
      .mockResolvedValueOnce({
        id: 55,
        windowId: 10,
        title: 'Development',
        color: 'blue',
        collapsed: false,
      })
      .mockRejectedValueOnce(new Error('No group with id: 999'));
    const tabGroupsUpdateMock = vi.fn().mockResolvedValue({});

    vi.stubGlobal('chrome', {
      tabs: {
        get: tabsGetMock,
        group: groupMock,
        ungroup: ungroupMock,
      },
      tabGroups: {
        query: tabGroupsQueryMock,
        get: tabGroupsGetMock,
        update: tabGroupsUpdateMock,
      },
    });

    const adapter = new ChromeBrowserAdapter();
    const createdId = await adapter.createGroup([1, 2], { title: 'Development', color: 'blue' });
    expect(createdId).toBe(55);
    expect(groupMock).toHaveBeenCalledWith({
      tabIds: [1, 2],
      createProperties: { windowId: 10 },
    });
    expect(tabGroupsUpdateMock).toHaveBeenCalledWith(55, { title: 'Development', color: 'blue' });
    expect(adapter.isTabMoveSuppressed(1)).toBe(true);
    expect(adapter.isGroupUpdateSuppressed(55)).toBe(true);

    await adapter.moveTabsToGroup([3], 55);
    expect(groupMock).toHaveBeenCalledWith({ groupId: 55, tabIds: [3] });

    await adapter.ungroupTabs([3]);
    expect(ungroupMock).toHaveBeenCalledWith([3]);

    const groups = await adapter.getGroups();
    expect(groups).toHaveLength(1);
    expect(groups[0]?.title).toBe('Development');

    expect((await adapter.getGroup(55))?.id).toBe(55);
    expect(await adapter.getGroup(999)).toBeNull();
  });

  it('extracts public page snippets for HTTP/HTTPS tabs and skips restricted schemes', async () => {
    const getMock = vi
      .fn()
      .mockResolvedValueOnce(makeChromeTab({ id: 7, url: 'https://airtable.com/app123/form' }))
      .mockResolvedValueOnce(makeChromeTab({ id: 8, url: 'chrome://settings' }));
    const executeScriptMock = vi
      .fn()
      .mockResolvedValue([
        { result: 'Apply for Software Engineer | Submit your candidate application' },
      ]);

    vi.stubGlobal('chrome', {
      tabs: { get: getMock },
      scripting: { executeScript: executeScriptMock },
    });

    const adapter = new ChromeBrowserAdapter();

    const snippet = await adapter.extractPageSnippet(7);
    expect(snippet).toBe('Apply for Software Engineer | Submit your candidate application');
    expect(executeScriptMock).toHaveBeenCalledTimes(1);

    const restrictedSnippet = await adapter.extractPageSnippet(8);
    expect(restrictedSnippet).toBeNull();
    expect(executeScriptMock).toHaveBeenCalledTimes(1);
  });
});
