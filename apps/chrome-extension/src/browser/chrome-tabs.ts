import { extractRegistrableDomain, isRestrictedUrl, type BrowserTab } from '@tabmind/core';

const UNGROUPED_ID = -1;

export function isValidChromeTab(tab: chrome.tabs.Tab): tab is chrome.tabs.Tab & { id: number } {
  return typeof tab.id === 'number' && tab.id >= 0;
}

/**
 * Converts a Chrome tab object into TabMind's browser-independent BrowserTab model.
 * Handles missing URLs, pending URLs, and restricted browser schemes safely.
 */
export function mapChromeTabToBrowserTab(tab: chrome.tabs.Tab): BrowserTab | null {
  if (!isValidChromeTab(tab)) {
    return null;
  }

  const rawUrl = tab.url ?? tab.pendingUrl;
  const restricted = isRestrictedUrl(rawUrl);
  const safeUrl = restricted || !rawUrl ? '' : rawUrl;
  const safeTitle = restricted ? '' : (tab.title ?? '');
  const domain = restricted ? '' : extractRegistrableDomain(safeUrl);

  const mapped: BrowserTab = {
    id: tab.id,
    url: safeUrl,
    title: safeTitle,
    domain,
    pinned: tab.pinned,
    windowId: tab.windowId,
    active: tab.active,
    restricted,
  };

  if (typeof tab.lastAccessed === 'number') {
    mapped.lastAccessed = tab.lastAccessed;
  }

  if (typeof tab.groupId === 'number' && tab.groupId !== UNGROUPED_ID && tab.groupId >= 0) {
    mapped.existingGroupId = tab.groupId;
  }

  if (typeof tab.openerTabId === 'number' && tab.openerTabId >= 0) {
    mapped.openerTabId = tab.openerTabId;
  }

  return mapped;
}
