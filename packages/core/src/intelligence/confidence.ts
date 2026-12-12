/**
 * Confidence thresholds and decision policy for Phase 3 classification.
 */

export type ConfidencePolicyAction = 'auto_group' | 'suggest_or_match' | 'ungrouped';

export interface ConfidenceThresholds {
  /** Minimum confidence eligible for automatic grouping (default: 0.85) */
  autoGroupMin: number;
  /** Minimum confidence to suggest or match existing context (default: 0.60) */
  suggestMin: number;
}

export const DEFAULT_CONFIDENCE_THRESHOLDS: Readonly<ConfidenceThresholds> = Object.freeze({
  autoGroupMin: 0.85,
  suggestMin: 0.6,
});

export function clampConfidence(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const clamped = Math.max(0, Math.min(1, value));
  return Math.round(clamped * 100) / 100;
}

export function evaluateConfidence(
  confidence: number,
  thresholds: ConfidenceThresholds = DEFAULT_CONFIDENCE_THRESHOLDS,
): ConfidencePolicyAction {
  if (confidence >= thresholds.autoGroupMin) {
    return 'auto_group';
  }
  if (confidence >= thresholds.suggestMin) {
    return 'suggest_or_match';
  }
  return 'ungrouped';
}
