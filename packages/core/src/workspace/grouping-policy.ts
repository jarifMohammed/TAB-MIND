import type { TabContext } from '../domain/context.js';
import type { Classification, UserPreferences, Workspace } from '../domain/models.js';
import { CLASSIFICATION_CATEGORIES } from '../intelligence/categories.js';
import type { TabAssignment } from './types.js';

export interface PolicyEvaluation {
  allowed: boolean;
  reason: string;
  action: 'assign' | 'reassign' | 'keep' | 'skip';
  nextStreak?: number;
}

export interface GroupingPolicyConfig {
  /** Number of consecutive strong differing observations before moving an assigned tab */
  reassignmentStreakThreshold?: number;
  /** Minimum confidence boost over existing assignment required for automatic move */
  reassignmentConfidenceDelta?: number;
  /** Minimum absolute confidence required to move an already-assigned tab */
  reassignmentMinConfidence?: number;
}

/**
 * Checks whether a tab's hostname/registrable domain matches any user-excluded domain.
 */
export function isDomainExcluded(
  hostname: string,
  registrableDomain: string,
  excludedDomains: readonly string[],
): boolean {
  if (excludedDomains.length === 0) {
    return false;
  }

  const lowerHost = hostname.toLowerCase();
  const lowerReg = registrableDomain.toLowerCase();

  for (const rawExcluded of excludedDomains) {
    const excluded = rawExcluded.trim().toLowerCase();
    if (!excluded) {
      continue;
    }
    if (lowerHost === excluded || lowerReg === excluded || lowerHost.endsWith(`.${excluded}`)) {
      return true;
    }
  }

  return false;
}

/**
 * Enforces grouping eligibility, manual override preservation, exclusions,
 * and hysteresis stability so tabs do not bounce unnecessarily between workspaces.
 */
export class GroupingPolicy {
  private readonly streakThreshold: number;
  private readonly confidenceDelta: number;
  private readonly reassignmentMinConfidence: number;

  constructor(config: GroupingPolicyConfig = {}) {
    this.streakThreshold = config.reassignmentStreakThreshold ?? 2;
    this.confidenceDelta = config.reassignmentConfidenceDelta ?? 0.08;
    this.reassignmentMinConfidence = config.reassignmentMinConfidence ?? 0.88;
  }

  evaluate(
    context: TabContext,
    classification: Classification,
    preferences: UserPreferences,
    existingAssignment: TabAssignment | undefined,
    targetWorkspace: Workspace | undefined,
    existingWorkspace: Workspace | undefined,
  ): PolicyEvaluation {
    if (!preferences.automaticGrouping) {
      return { allowed: false, action: 'skip', reason: 'Automatic grouping is disabled' };
    }

    if (!context.supported) {
      return { allowed: false, action: 'skip', reason: 'Unsupported or restricted URL' };
    }

    if (context.pinned) {
      return { allowed: false, action: 'skip', reason: 'Pinned tabs are never auto-grouped' };
    }

    if (
      isDomainExcluded(context.hostname, context.registrableDomain, preferences.excludedDomains)
    ) {
      return { allowed: false, action: 'skip', reason: 'Domain is excluded by user preferences' };
    }

    if (existingAssignment?.source === 'manual' && preferences.preserveManualGroups) {
      return { allowed: false, action: 'keep', reason: 'Manual tab override preserved' };
    }

    if (
      existingWorkspace?.manuallyManaged &&
      preferences.preserveManualGroups &&
      existingAssignment
    ) {
      return {
        allowed: false,
        action: 'keep',
        reason: 'Tab belongs to manually managed workspace',
      };
    }

    if (classification.category === CLASSIFICATION_CATEGORIES.UNCATEGORIZED) {
      if (existingAssignment) {
        return {
          allowed: false,
          action: 'keep',
          reason: 'Keeping existing assignment instead of moving to Uncategorized',
        };
      }
      return { allowed: false, action: 'skip', reason: 'Tab classified as Uncategorized' };
    }

    // New assignment (tab is not currently assigned to any workspace)
    if (!existingAssignment) {
      const canMatchExistingWithLowerConfidence =
        targetWorkspace !== undefined &&
        classification.confidence >= 0.6 &&
        classification.workspaceId === targetWorkspace.id;

      if (
        classification.confidence < preferences.minimumConfidence &&
        !canMatchExistingWithLowerConfidence
      ) {
        return {
          allowed: false,
          action: 'skip',
          reason: 'Classification confidence below minimum threshold',
        };
      }

      return {
        allowed: true,
        action: 'assign',
        reason: 'Eligible for workspace assignment',
      };
    }

    // Tab is already assigned to the matched target workspace
    if (targetWorkspace && existingAssignment.workspaceId === targetWorkspace.id) {
      return {
        allowed: false,
        action: 'keep',
        reason: 'Tab already assigned to matching workspace',
      };
    }

    // Tab is already assigned to a workspace of the same category (avoid creating duplicate group)
    if (!targetWorkspace && existingWorkspace?.category === classification.category) {
      return {
        allowed: false,
        action: 'keep',
        reason: 'Tab already in workspace of matching category',
      };
    }

    // Hysteresis check before moving a tab to a different workspace
    const requiredConfidence = Math.max(
      preferences.minimumConfidence,
      this.reassignmentMinConfidence,
      existingAssignment.confidence + this.confidenceDelta,
    );

    if (classification.confidence < Math.min(1, requiredConfidence)) {
      return {
        allowed: false,
        action: 'keep',
        reason: 'Hysteresis: insufficient evidence to move assigned tab',
      };
    }

    const previousStreak =
      existingAssignment.pendingReassignment &&
      ((targetWorkspace &&
        existingAssignment.pendingReassignment.targetWorkspaceId === targetWorkspace.id) ||
        (!targetWorkspace &&
          existingAssignment.pendingReassignment.category === classification.category))
        ? existingAssignment.pendingReassignment.streak
        : 0;

    const nextStreak = previousStreak + 1;
    if (nextStreak < this.streakThreshold) {
      return {
        allowed: false,
        action: 'keep',
        reason: `Hysteresis: awaiting confirmation streak (${String(nextStreak)}/${String(this.streakThreshold)})`,
        nextStreak,
      };
    }

    return {
      allowed: true,
      action: 'reassign',
      reason: 'Strong sustained classification shift confirmed',
      nextStreak,
    };
  }
}
