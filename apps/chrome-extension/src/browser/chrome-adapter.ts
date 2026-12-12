import type { BrowserAdapter, BrowserTab } from '@tabmind/core';
import { mapChromeTabToBrowserTab } from './chrome-tabs.js';

/**
 * Chrome Extension implementation of the BrowserAdapter port.
 */
export class ChromeBrowserAdapter implements BrowserAdapter {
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
}
