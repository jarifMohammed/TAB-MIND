import type { BrowserTab } from '../domain/models.js';

/**
 * Outbound port for querying browser tab and window state.
 * Chrome-specific implementations live in apps/chrome-extension.
 */
export interface BrowserAdapter {
  getTabs(): Promise<BrowserTab[]>;
  getTab(tabId: number): Promise<BrowserTab | null>;
  getCurrentWindowId(): Promise<number | null>;
}
