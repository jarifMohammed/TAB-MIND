/**
 * Core domain models for TabMind.
 *
 * Strictly browser-independent: must never import or reference Chrome APIs or DOM globals.
 */

export interface BrowserTab {
  id: number;
  url: string;
  title: string;
  domain: string;
  lastAccessed?: number;
  createdAt?: number;
  pinned: boolean;
  existingGroupId?: number;
  windowId?: number;
  active?: boolean;
  restricted?: boolean;
  openerTabId?: number;
  pageSnippet?: string;
}

export interface Workspace {
  id: string;
  name: string;
  category: string;
  tabIds: number[];
  keywords?: string[];
  domains?: string[];
  description?: string;
  createdAt: number;
  updatedAt: number;
  color?: string;
  manuallyManaged: boolean;
}

export type ClassificationSource = 'rule' | 'semantic' | 'user';

export interface Classification {
  category: string;
  workspaceId?: string;
  confidence: number;
  source: ClassificationSource;
  reason?: string;
}

export interface UserPreferences {
  automaticGrouping: boolean;
  minimumConfidence: number;
  preserveManualGroups: boolean;
  allowSemanticClassification: boolean;
  allowPageSnippetExtraction?: boolean;
  excludedDomains: string[];
}

export const DEFAULT_USER_PREFERENCES: Readonly<UserPreferences> = Object.freeze({
  automaticGrouping: true,
  minimumConfidence: 0.85,
  preserveManualGroups: true,
  allowSemanticClassification: true,
  allowPageSnippetExtraction: true,
  excludedDomains: [],
});

export const EXTENSION_METADATA = Object.freeze({
  name: 'TabMind',
  version: '0.1.0',
  description:
    'Local-first, context-aware Chrome extension that organizes browser tabs into meaningful task-level groups.',
});
