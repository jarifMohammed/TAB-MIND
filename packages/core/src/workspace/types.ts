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

export interface PersistedWorkspaceState {
  schemaVersion: 1;
  workspaces: Record<string, Workspace>;
  assignments: Record<number, TabAssignment>;
  groupBindings: WorkspaceGroupBinding[];
  classificationCache: Record<string, CachedClassificationEntry>;
  updatedAt: number;
}

export function createEmptyWorkspaceState(now = 0): PersistedWorkspaceState {
  return {
    schemaVersion: 1,
    workspaces: {},
    assignments: {},
    groupBindings: [],
    classificationCache: {},
    updatedAt: now,
  };
}
