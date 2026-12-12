import type { BrowserAdapter, BrowserGroup, BrowserTab, GroupOptions } from '@tabmind/core';
import { mapChromeGroupToBrowserGroup } from './chrome-tab-groups.js';
import { mapChromeTabToBrowserTab } from './chrome-tabs.js';

function toNonEmptyTuple(tabIds: readonly number[]): [number, ...number[]] | null {
  const first = tabIds[0];
  if (first === undefined) {
    return null;
  }
  return [first, ...tabIds.slice(1)];
}

/**
 * Chrome Extension implementation of the BrowserAdapter port,
 * including native Tab Groups API integration and echo-suppression tracking.
 */
export class ChromeBrowserAdapter implements BrowserAdapter {
  private readonly suppressedGroupUpdates = new Map<number, number>();
  private readonly suppressedTabMoves = new Map<number, number>();
  private readonly suppressionWindowMs = 1500;

  isGroupUpdateSuppressed(groupId: number, now = Date.now()): boolean {
    const expiresAt = this.suppressedGroupUpdates.get(groupId);
    if (expiresAt === undefined) {
      return false;
    }
    if (now > expiresAt) {
      this.suppressedGroupUpdates.delete(groupId);
      return false;
    }
    return true;
  }

  isTabMoveSuppressed(tabId: number, now = Date.now()): boolean {
    const expiresAt = this.suppressedTabMoves.get(tabId);
    if (expiresAt === undefined) {
      return false;
    }
    if (now > expiresAt) {
      this.suppressedTabMoves.delete(tabId);
      return false;
    }
    return true;
  }

  private markSuppressedTabs(tabIds: readonly number[]): void {
    const expiresAt = Date.now() + this.suppressionWindowMs;
    for (const id of tabIds) {
      this.suppressedTabMoves.set(id, expiresAt);
    }
  }

  private markSuppressedGroup(groupId: number): void {
    this.suppressedGroupUpdates.set(groupId, Date.now() + this.suppressionWindowMs);
  }

  async getTabs(): Promise<BrowserTab[]> {
    const chromeTabs = await chrome.tabs.query({});
    const mapped: BrowserTab[] = [];

    for (const tab of chromeTabs) {
      const domainTab = mapChromeTabToBrowserTab(tab);
      if (domainTab) {
        mapped.push(domainTab);
      }
    }

    return mapped;
  }

  async getTab(tabId: number): Promise<BrowserTab | null> {
    try {
      const tab = await chrome.tabs.get(tabId);
      return mapChromeTabToBrowserTab(tab);
    } catch {
      return null;
    }
  }

  async getCurrentWindowId(): Promise<number | null> {
    try {
      const activeTabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      const activeTab = activeTabs[0];
      return activeTab && typeof activeTab.windowId === 'number' && activeTab.windowId >= 0
        ? activeTab.windowId
        : null;
    } catch {
      return null;
    }
  }

  async getGroups(): Promise<BrowserGroup[]> {
    const groups = await chrome.tabGroups.query({});
    return groups.map(mapChromeGroupToBrowserGroup);
  }

  async getGroup(groupId: number): Promise<BrowserGroup | null> {
    try {
      const group = await chrome.tabGroups.get(groupId);
      return mapChromeGroupToBrowserGroup(group);
    } catch {
      return null;
    }
  }

  async createGroup(tabIds: number[], options?: GroupOptions): Promise<number> {
    const tuple = toNonEmptyTuple(tabIds);
    if (!tuple) {
      throw new Error('Cannot create Chrome tab group with empty tabIds');
    }

    this.markSuppressedTabs(tuple);
    const groupId = await chrome.tabs.group({ tabIds: tuple });
    this.markSuppressedGroup(groupId);

    if (
      options &&
      (options.title !== undefined ||
        options.color !== undefined ||
        options.collapsed !== undefined)
    ) {
      await this.updateGroup(groupId, options);
    }

    return groupId;
  }

  async moveTabsToGroup(tabIds: number[], groupId: number): Promise<void> {
    const tuple = toNonEmptyTuple(tabIds);
    if (!tuple) {
      return;
    }
    this.markSuppressedTabs(tuple);
    this.markSuppressedGroup(groupId);
    await chrome.tabs.group({ groupId, tabIds: tuple });
  }

  async ungroupTabs(tabIds: number[]): Promise<void> {
    const tuple = toNonEmptyTuple(tabIds);
    if (!tuple) {
      return;
    }
    this.markSuppressedTabs(tuple);
    await chrome.tabs.ungroup(tuple);
  }

  async updateGroup(groupId: number, options: GroupOptions): Promise<void> {
    const updateProperties: chrome.tabGroups.UpdateProperties = {};
    if (options.title !== undefined) {
      updateProperties.title = options.title;
    }
    if (options.color !== undefined) {
      updateProperties.color = options.color;
    }
    if (options.collapsed !== undefined) {
      updateProperties.collapsed = options.collapsed;
    }

    if (Object.keys(updateProperties).length === 0) {
      return;
    }

    this.markSuppressedGroup(groupId);
    await chrome.tabGroups.update(groupId, updateProperties);
  }
}
