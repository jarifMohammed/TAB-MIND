import type { Workspace } from '../domain/models.js';

export type TabGroupColor =
  'grey' | 'blue' | 'red' | 'yellow' | 'green' | 'pink' | 'purple' | 'cyan' | 'orange';

export const CHROME_GROUP_COLORS: readonly TabGroupColor[] = [
  'blue',
  'cyan',
  'green',
  'purple',
  'orange',
  'pink',
  'yellow',
  'red',
  'grey',
];

export type AssignmentSource = 'auto' | 'manual';

export interface PendingReassignment {
  targetWorkspaceId: string;
  category: string;
  confidence: number;
  streak: number;
  firstSeenAt: number;
}

export interface TabAssignment {
  tabId: number;
  workspaceId: string;
  category: string;
  confidence: number;
  source: AssignmentSource;
  assignedAt: number;
  updatedAt: number;
  pendingReassignment?: PendingReassignment;
}

export interface WorkspaceGroupBinding {
  workspaceId: string;
  windowId: number;
  chromeGroupId: number;
  title: string;
  color: TabGroupColor;
  updatedAt: number;
}

export interface CachedClassificationEntry {
  key: string;
  category: string;
  confidence: number;
  reason?: string;
  updatedAt: number;
}

export const CURRENT_CLASSIFIER_VERSION = 2;

export interface PersistedWorkspaceState {
  schemaVersion: 1;
  classifierVersion?: number;
  workspaces: Record<string, Workspace>;
  assignments: Record<number, TabAssignment>;
  groupBindings: WorkspaceGroupBinding[];
  classificationCache: Record<string, CachedClassificationEntry>;
  userUngroupedUrls?: Record<number, string>;
  updatedAt: number;
}

export function createEmptyWorkspaceState(now = 0): PersistedWorkspaceState {
  return {
    schemaVersion: 1,
    classifierVersion: CURRENT_CLASSIFIER_VERSION,
    workspaces: {},
    assignments: {},
    groupBindings: [],
    classificationCache: {},
    userUngroupedUrls: {},
    updatedAt: now,
  };
}
