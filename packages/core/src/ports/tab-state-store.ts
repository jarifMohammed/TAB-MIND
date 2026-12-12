/**
 * Persistent snapshot of a tracked tab used to reconstruct state across
 * Manifest V3 service worker restarts and deduplicate redundant events.
 */
export interface TrackedTabRecord {
  id: number;
  windowId: number;
  url: string;
  title: string;
  domain: string;
  pinned: boolean;
  active: boolean;
  existingGroupId?: number;
  restricted: boolean;
  loadComplete?: boolean;
  updatedAt: number;
}

export interface TabStateSnapshot {
  schemaVersion: 1;
  tabs: Record<number, TrackedTabRecord>;
  lastFocusedWindowId: number | null;
  lastInitializedAt: number | null;
}

/**
 * Outbound port for storing tracked tab snapshots outside volatile worker memory.
 */
export interface TabStateStore {
  loadSnapshot(): Promise<TabStateSnapshot>;
  saveSnapshot(snapshot: TabStateSnapshot): Promise<void>;
}

export function createEmptyTabStateSnapshot(): TabStateSnapshot {
  return {
    schemaVersion: 1,
    tabs: {},
    lastFocusedWindowId: null,
    lastInitializedAt: null,
  };
}
