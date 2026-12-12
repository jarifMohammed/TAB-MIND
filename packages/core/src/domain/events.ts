/**
 * Browser lifecycle and tab event domain definitions.
 */

import type { BrowserTab } from './models.js';

export type BrowserEventType =
  | 'tab_created'
  | 'tab_updated'
  | 'tab_activated'
  | 'tab_removed'
  | 'window_focused'
  | 'startup'
  | 'installed';

export interface TabCreatedEvent {
  type: 'tab_created';
  tab: BrowserTab;
  timestamp: number;
}

export interface TabUpdatedEvent {
  type: 'tab_updated';
  tabId: number;
  tab: BrowserTab;
  status?: string;
  timestamp: number;
}

export interface TabActivatedEvent {
  type: 'tab_activated';
  tabId: number;
  windowId: number;
  timestamp: number;
}

export interface TabRemovedEvent {
  type: 'tab_removed';
  tabId: number;
  windowId: number;
  isWindowClosing: boolean;
  timestamp: number;
}

export interface WindowFocusedEvent {
  type: 'window_focused';
  windowId: number | null;
  timestamp: number;
}

export type BrowserEvent =
  TabCreatedEvent | TabUpdatedEvent | TabActivatedEvent | TabRemovedEvent | WindowFocusedEvent;

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

/**
 * Returns true when a URL is missing, unparseable, or belongs to a restricted browser scheme
 * (such as chrome://, about:, devtools://, chrome-extension://, file://, etc.).
 */
export function isRestrictedUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) {
    return true;
  }

  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    return true;
  }

  try {
    const parsed = new URL(trimmed);
    return !ALLOWED_PROTOCOLS.has(parsed.protocol);
  } catch {
    return true;
  }
}

/**
 * Extracts a safe lowercase hostname for supported HTTP/HTTPS URLs.
 * Returns an empty string for restricted or invalid URLs.
 * Full public-suffix domain parsing will be introduced in Phase 2.
 */
export function extractBasicHostname(rawUrl: string | undefined): string {
  if (isRestrictedUrl(rawUrl) || !rawUrl) {
    return '';
  }

  try {
    return new URL(rawUrl.trim()).hostname.toLowerCase();
  } catch {
    return '';
  }
}
