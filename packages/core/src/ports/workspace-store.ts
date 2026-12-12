import type { UserPreferences } from '../domain/models.js';
import type { PersistedWorkspaceState } from '../workspace/types.js';

export interface PreferencesStore {
  loadPreferences(): Promise<UserPreferences>;
  savePreferences(preferences: UserPreferences): Promise<void>;
}

export interface WorkspaceStateStore {
  loadState(): Promise<PersistedWorkspaceState>;
  saveState(state: PersistedWorkspaceState): Promise<void>;
  clearState(): Promise<void>;
}
