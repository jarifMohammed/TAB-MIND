import { describe, expect, it } from 'vitest';
import {
  clampConfidence,
  DEFAULT_CONFIDENCE_THRESHOLDS,
  evaluateConfidence,
} from '../src/index.js';

describe('confidence scoring and policy', () => {
  it('clamps and rounds confidence values cleanly', () => {
    expect(clampConfidence(-0.3)).toBe(0);
    expect(clampConfidence(1.4)).toBe(1);
    expect(clampConfidence(Number.NaN)).toBe(0);
    expect(clampConfidence(0.854)).toBe(0.85);
    expect(clampConfidence(0.856)).toBe(0.86);
  });

  it('maps confidence bands to auto_group, suggest_or_match, and ungrouped', () => {
    expect(DEFAULT_CONFIDENCE_THRESHOLDS).toEqual({
      autoGroupMin: 0.85,
      suggestMin: 0.6,
    });

    expect(evaluateConfidence(1)).toBe('auto_group');
    expect(evaluateConfidence(0.85)).toBe('auto_group');
    expect(evaluateConfidence(0.84)).toBe('suggest_or_match');
    expect(evaluateConfidence(0.6)).toBe('suggest_or_match');
    expect(evaluateConfidence(0.59)).toBe('ungrouped');
    expect(evaluateConfidence(0)).toBe('ungrouped');
  });
});
