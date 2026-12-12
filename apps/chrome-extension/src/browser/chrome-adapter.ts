import {
  isRestrictedUrl,
  type BrowserAdapter,
  type BrowserGroup,
  type BrowserTab,
  type GroupOptions,
} from '@tabmind/core';
import { mapChromeGroupToBrowserGroup } from './chrome-tab-groups.js';
import { mapChromeTabToBrowserTab } from './chrome-tabs.js';

/**
 * Executed in-page via chrome.scripting.executeScript to extract a short,
 * privacy-safe snippet of public headings, meta descriptions, and visible non-form text.
 * Explicitly skips inputs, textareas, selects, password fields, and contenteditable elements.
 */
function readPublicPageSnippet(): string {
  const parts: string[] = [];

  const ogTitle = document.querySelector('meta[property="og:title"]')?.getAttribute('content');
  if (ogTitle && ogTitle.trim()) {
    parts.push(ogTitle.trim());
  }

  const metaDesc =
    document.querySelector('meta[name="description"]')?.getAttribute('content') ??
    document.querySelector('meta[property="og:description"]')?.getAttribute('content');
  if (metaDesc && metaDesc.trim()) {
    parts.push(metaDesc.trim());
  }

  const CHROME_CHROME_SELECTOR =
    'header, nav, footer, [role="navigation"], [role="banner"], [role="contentinfo"]';

  const headings = document.querySelectorAll('h1, h2, h3, [role="heading"]');
  for (let i = 0; i < headings.length && parts.length < 7; i++) {
    const heading = headings[i];
    if (!heading || heading.closest(CHROME_CHROME_SELECTOR)) {
      continue;
    }
    const text = heading.textContent.trim();
    if (text) {
      parts.push(text);
    }
  }

  const labels = document.querySelectorAll('label, button[type="submit"]');
  const labelTexts: string[] = [];
  for (let i = 0; i < labels.length && labelTexts.length < 8; i++) {
    const label = labels[i];
    if (!label || label.closest(CHROME_CHROME_SELECTOR)) {
      continue;
    }
    const text = label.textContent.replace(/\s+/g, ' ').trim();
    if (text && text.length <= 80) {
      labelTexts.push(text);
    }
  }
  if (labelTexts.length > 0) {
    parts.push(labelTexts.join(' · '));
  }

  const root = document.querySelector('main, article') ?? document.body;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) {
        return NodeFilter.FILTER_REJECT;
      }
      const tag = parent.tagName;
      if (
        tag === 'SCRIPT' ||
        tag === 'STYLE' ||
        tag === 'NOSCRIPT' ||
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        tag === 'OPTION' ||
        parent.isContentEditable ||
        parent.closest(
          'header, nav, footer, [role="navigation"], [role="banner"], [role="contentinfo"], input, textarea, select, [contenteditable="true"], [type="password"]',
        )
      ) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  let bodyText = '';
  let current = walker.nextNode();
  while (current && bodyText.length < 900) {
    const chunk = current.textContent?.replace(/\s+/g, ' ').trim();
    if (chunk) {
      bodyText += (bodyText ? ' ' : '') + chunk;
    }
    current = walker.nextNode();
  }

  if (bodyText) {
    parts.push(bodyText.slice(0, 900));
  }

  return parts.join(' | ').replace(/\s+/g, ' ').trim().slice(0, 1400);
}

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

    let targetWindowId = options?.windowId;
    if (targetWindowId === undefined || targetWindowId < 0) {
      const firstTab = await chrome.tabs.get(tuple[0]);
      targetWindowId = firstTab.windowId;
    }

    this.markSuppressedTabs(tuple);
    const groupId = await chrome.tabs.group({
      tabIds: tuple,
      ...(targetWindowId >= 0 ? { createProperties: { windowId: targetWindowId } } : {}),
    });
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

  async extractPageSnippet(tabId: number): Promise<string | null> {
    try {
      const tab = await chrome.tabs.get(tabId);
      const rawUrl = tab.url ?? tab.pendingUrl;
      if (isRestrictedUrl(rawUrl)) {
        return null;
      }

      const results = await chrome.scripting.executeScript({
        target: { tabId },
        func: readPublicPageSnippet,
      });

      const snippet = results[0]?.result;
      return typeof snippet === 'string' && snippet.trim().length > 0 ? snippet.trim() : null;
    } catch {
      return null;
    }
  }
}
