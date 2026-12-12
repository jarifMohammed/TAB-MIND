import type { TabContext } from '../domain/context.js';
import type { Classification, Workspace } from '../domain/models.js';
import { CLASSIFICATION_CATEGORIES } from '../intelligence/categories.js';

export interface WorkspaceMatch {
  workspace: Workspace;
  score: number;
  reason: string;
}

/**
 * Matches a classified tab to an existing workspace to prevent duplicate workspaces
 * and consolidate related cross-domain tabs (e.g. GitHub + Stripe + Stack Overflow + PostgreSQL).
 */
export class WorkspaceMatcher {
  findMatch(
    context: TabContext,
    classification: Classification,
    workspaces: readonly Workspace[],
  ): WorkspaceMatch | null {
    if (
      workspaces.length === 0 ||
      classification.category === CLASSIFICATION_CATEGORIES.UNCATEGORIZED
    ) {
      return null;
    }

    // 1. Honor explicit workspace hint from classifier if it exists and matches category
    if (classification.workspaceId) {
      const hinted = workspaces.find((ws) => ws.id === classification.workspaceId);
      if (hinted && hinted.category === classification.category) {
        return {
          workspace: hinted,
          score: 1,
          reason: 'Explicit classification workspace hint',
        };
      }
    }

    const tabKeywords = new Set(context.keywords);
    let bestMatch: WorkspaceMatch | null = null;

    for (const workspace of workspaces) {
      const wsKeywords = workspace.keywords ?? [];
      const wsDomains = workspace.domains ?? [];

      const sharedKeywords = wsKeywords.filter((kw) => tabKeywords.has(kw));
      const sameDomain = wsDomains.includes(context.registrableDomain);
      const sameCategory = workspace.category === classification.category;

      if (!sameCategory && sharedKeywords.length < 2) {
        continue;
      }

      let score = 0;
      if (sameCategory) {
        score += 0.5;
      }
      score += Math.min(0.4, sharedKeywords.length * 0.15);
      if (sameDomain) {
        score += 0.1;
      }
      if (workspace.tabIds.length > 0) {
        score += 0.02;
      }

      if (!bestMatch || score > bestMatch.score) {
        bestMatch = {
          workspace,
          score,
          reason: sameCategory
            ? `Same category (${workspace.category}) with ${String(sharedKeywords.length)} shared keywords`
            : `Cross-category topic overlap (${String(sharedKeywords.length)} shared keywords)`,
        };
      }
    }

    return bestMatch;
  }
}
