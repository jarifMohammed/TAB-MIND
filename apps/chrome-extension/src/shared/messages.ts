import type { CoordinatorSnapshot, UserPreferences, Workspace } from '@tabmind/core';

export type PopupRequest =
  | { type: 'GET_SNAPSHOT' }
  | { type: 'UPDATE_PREFERENCES'; preferences: Partial<UserPreferences> }
  | { type: 'RENAME_WORKSPACE'; workspaceId: string; newName: string }
  | {
      type: 'ASSIGN_TAB';
      tabId: number;
      workspaceId?: string;
      newWorkspaceName?: string;
      category?: string;
    }
  | { type: 'UNGROUP_TAB'; tabId: number }
  | { type: 'REORGANIZE_ALL' }
  | { type: 'CLEAR_WORKSPACE_DATA' };

export type PopupResponse =
  | { ok: true; snapshot: CoordinatorSnapshot; renamedWorkspace?: Workspace | null }
  | { ok: false; error: string };
