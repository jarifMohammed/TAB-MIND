import type { TabContext } from '../domain/context.js';
import type { Workspace } from '../domain/models.js';
import { CLASSIFICATION_CATEGORIES } from '../intelligence/categories.js';
import {
  CHROME_GROUP_COLORS,
  type AssignmentSource,
  type PersistedWorkspaceState,
  type TabGroupColor,
} from './types.js';

const CATEGORY_COLORS: Record<string, TabGroupColor> = {
  [CLASSIFICATION_CATEGORIES.DEVELOPMENT]: 'blue',
  [CLASSIFICATION_CATEGORIES.RESEARCH]: 'purple',
  [CLASSIFICATION_CATEGORIES.EDUCATION]: 'cyan',
  [CLASSIFICATION_CATEGORIES.CAREER]: 'green',
  [CLASSIFICATION_CATEGORIES.SHOPPING]: 'orange',
  [CLASSIFICATION_CATEGORIES.ENTERTAINMENT]: 'pink',
  [CLASSIFICATION_CATEGORIES.COMMUNICATION]: 'yellow',
  [CLASSIFICATION_CATEGORIES.FINANCE]: 'green',
  [CLASSIFICATION_CATEGORIES.UNCATEGORIZED]: 'grey',
};

const MAX_WORKSPACE_KEYWORDS = 24;
const MAX_WORKSPACE_DOMAINS = 16;

function pickWorkspaceColor(category: string, existingCount: number): TabGroupColor {
  const mapped = CATEGORY_COLORS[category];
  if (mapped) {
    return mapped;
  }
  return CHROME_GROUP_COLORS[existingCount % CHROME_GROUP_COLORS.length] ?? 'blue';
}

function mergeUnique(
  existing: readonly string[] | undefined,
  incoming: readonly string[],
  limit: number,
): string[] {
  const seen = new Set(existing ?? []);
  for (const item of incoming) {
    if (item && !seen.has(item)) {
      seen.add(item);
      if (seen.size >= limit) {
        break;
      }
    }
  }
  return Array.from(seen);
}

/**
 * Manages CRUD mutations on PersistedWorkspaceState (workspace creation,
 * tab assignments, manual renames, overrides, and tab/group removals).
 */
export class WorkspaceManager {
  createWorkspace(
    state: PersistedWorkspaceState,
    params: {
      name: string;
      category: string;
      manuallyManaged?: boolean;
      color?: TabGroupColor;
      keywords?: readonly string[];
      domains?: readonly string[];
    },
    now: number,
  ): Workspace {
    const existingCount = Object.keys(state.workspaces).length;
    const id = `ws_${String(now)}_${String(existingCount + 1)}`;
    const color = params.color ?? pickWorkspaceColor(params.category, existingCount);

    const workspace: Workspace = {
      id,
      name: params.name.trim() || params.category,
      category: params.category,
      tabIds: [],
      keywords: params.keywords ? mergeUnique([], params.keywords, MAX_WORKSPACE_KEYWORDS) : [],
      domains: params.domains ? mergeUnique([], params.domains, MAX_WORKSPACE_DOMAINS) : [],
      createdAt: now,
      updatedAt: now,
      color,
      manuallyManaged: params.manuallyManaged ?? false,
    };

    state.workspaces[id] = workspace;
    state.updatedAt = now;
    return workspace;
  }

  assignTab(
    state: PersistedWorkspaceState,
    params: {
      tabId: number;
      workspaceId: string;
      confidence: number;
      source: AssignmentSource;
      context?: TabContext;
    },
    now: number,
  ): boolean {
    const targetWorkspace = state.workspaces[params.workspaceId];
    if (!targetWorkspace) {
      return false;
    }

    const previousAssignment = state.assignments[params.tabId];
    if (previousAssignment && previousAssignment.workspaceId !== params.workspaceId) {
      const oldWs = state.workspaces[previousAssignment.workspaceId];
      if (oldWs) {
        oldWs.tabIds = oldWs.tabIds.filter((id) => id !== params.tabId);
        oldWs.updatedAt = now;
      }
    }

    if (!targetWorkspace.tabIds.includes(params.tabId)) {
      targetWorkspace.tabIds.push(params.tabId);
    }

    if (params.context && params.context.supported) {
      const structuralKeywords = [...params.context.titleKeywords, ...params.context.urlKeywords];
      targetWorkspace.keywords = mergeUnique(
        targetWorkspace.keywords,
        structuralKeywords,
        MAX_WORKSPACE_KEYWORDS,
      );
      if (params.context.registrableDomain) {
        targetWorkspace.domains = mergeUnique(
          targetWorkspace.domains,
          [params.context.registrableDomain],
          MAX_WORKSPACE_DOMAINS,
        );
      }
    }

    targetWorkspace.updatedAt = now;

    state.assignments[params.tabId] = {
      tabId: params.tabId,
      workspaceId: params.workspaceId,
      category: targetWorkspace.category,
      confidence: params.confidence,
      source: params.source,
      assignedAt: previousAssignment?.assignedAt ?? now,
      updatedAt: now,
    };
    state.updatedAt = now;
    return true;
  }

  unassignTab(state: PersistedWorkspaceState, tabId: number, now: number): boolean {
    const assignment = state.assignments[tabId];
    let changed = false;

    if (assignment) {
      Reflect.deleteProperty(state.assignments, tabId);
      changed = true;
    }

    for (const workspace of Object.values(state.workspaces)) {
      if (workspace.tabIds.includes(tabId)) {
        workspace.tabIds = workspace.tabIds.filter((id) => id !== tabId);
        workspace.updatedAt = now;
        changed = true;
      }
    }

    if (changed) {
      this.pruneEmptyAutoWorkspaces(state);
      state.updatedAt = now;
    }

    return changed;
  }

  renameWorkspace(
    state: PersistedWorkspaceState,
    workspaceId: string,
    newName: string,
    now: number,
  ): Workspace | null {
    const workspace = state.workspaces[workspaceId];
    const trimmed = newName.trim();
    if (!workspace || !trimmed) {
      return null;
    }

    workspace.name = trimmed;
    workspace.manuallyManaged = true;
    workspace.updatedAt = now;
    state.updatedAt = now;

    for (const binding of state.groupBindings) {
      if (binding.workspaceId === workspaceId) {
        binding.title = trimmed;
        binding.updatedAt = now;
      }
    }

    return workspace;
  }

  pruneEmptyAutoWorkspaces(state: PersistedWorkspaceState): string[] {
    const removedIds: string[] = [];

    for (const [id, workspace] of Object.entries(state.workspaces)) {
      if (!workspace.manuallyManaged && workspace.tabIds.length === 0) {
        Reflect.deleteProperty(state.workspaces, id);
        removedIds.push(id);
      }
    }

    if (removedIds.length > 0) {
      const removedSet = new Set(removedIds);
      state.groupBindings = state.groupBindings.filter((b) => !removedSet.has(b.workspaceId));
    }

    return removedIds;
  }
}
