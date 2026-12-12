import { describe, expect, it } from 'vitest';
import { DEFAULT_USER_PREFERENCES, EXTENSION_METADATA } from '../src/index.js';

describe('@tabmind/core domain models', () => {
  it('exposes accurate extension metadata', () => {
    expect(EXTENSION_METADATA.name).toBe('TabMind');
    expect(EXTENSION_METADATA.version).toBe('0.1.0');
    expect(EXTENSION_METADATA.description.length).toBeGreaterThan(20);
  });

  it('provides safe default user preferences', () => {
    expect(DEFAULT_USER_PREFERENCES).toEqual({
      automaticGrouping: true,
      minimumConfidence: 0.85,
      preserveManualGroups: true,
      allowSemanticClassification: true,
      allowPageSnippetExtraction: true,
      excludedDomains: [],
    });
    expect(Object.isFrozen(DEFAULT_USER_PREFERENCES)).toBe(true);
  });
});
