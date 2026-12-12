import type { BrowserTab } from '../domain/models.js';
import type { TabGroupColor } from '../workspace/types.js';

export interface BrowserGroup {
  id: number;
  windowId: number;
  title: string;
  color: TabGroupColor;
  collapsed: boolean;
}

export interface GroupOptions {
  title?: string;
  color?: TabGroupColor;
  collapsed?: boolean;
  windowId?: number;
}

/**
 * Outbound port for querying and mutating browser tabs and native tab groups.
 * Chrome-specific implementations live in apps/chrome-extension.
 */
export interface BrowserAdapter {
  getTabs(): Promise<BrowserTab[]>;
  getTab(tabId: number): Promise<BrowserTab | null>;
  getCurrentWindowId(): Promise<number | null>;
  getGroups(): Promise<BrowserGroup[]>;
  getGroup(groupId: number): Promise<BrowserGroup | null>;
  createGroup(tabIds: number[], options?: GroupOptions): Promise<number>;
  moveTabsToGroup(tabIds: number[], groupId: number): Promise<void>;
  ungroupTabs(tabIds: number[]): Promise<void>;
  updateGroup(groupId: number, options: GroupOptions): Promise<void>;
  extractPageSnippet?(tabId: number): Promise<string | null>;
}
