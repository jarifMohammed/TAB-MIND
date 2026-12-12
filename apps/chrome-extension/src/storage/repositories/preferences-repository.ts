import {
  DEFAULT_USER_PREFERENCES,
  type CoreLogger,
  type PreferencesStore,
  type UserPreferences,
} from '@tabmind/core';

export const PREFERENCES_STORAGE_KEY = 'tabmind:preferences';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validatePreferences(raw: unknown): UserPreferences | null {
  if (!isRecord(raw)) {
    return null;
  }

  const excludedDomains = Array.isArray(raw.excludedDomains)
    ? raw.excludedDomains
        .filter((d): d is string => typeof d === 'string')
        .map((d) => d.trim().toLowerCase())
        .filter((d) => d.length > 0)
    : DEFAULT_USER_PREFERENCES.excludedDomains;

  const minimumConfidence =
    typeof raw.minimumConfidence === 'number' &&
    Number.isFinite(raw.minimumConfidence) &&
    raw.minimumConfidence >= 0 &&
    raw.minimumConfidence <= 1
      ? raw.minimumConfidence
      : DEFAULT_USER_PREFERENCES.minimumConfidence;

  return {
    automaticGrouping:
      typeof raw.automaticGrouping === 'boolean'
        ? raw.automaticGrouping
        : DEFAULT_USER_PREFERENCES.automaticGrouping,
    minimumConfidence,
    preserveManualGroups:
      typeof raw.preserveManualGroups === 'boolean'
        ? raw.preserveManualGroups
        : DEFAULT_USER_PREFERENCES.preserveManualGroups,
    allowSemanticClassification:
      typeof raw.allowSemanticClassification === 'boolean'
        ? raw.allowSemanticClassification
        : DEFAULT_USER_PREFERENCES.allowSemanticClassification,
    allowPageSnippetExtraction:
      typeof raw.allowPageSnippetExtraction === 'boolean'
        ? raw.allowPageSnippetExtraction
        : DEFAULT_USER_PREFERENCES.allowPageSnippetExtraction,
    excludedDomains,
  };
}

/**
 * Persists UserPreferences in chrome.storage.local with runtime schema validation.
 */
export class ChromePreferencesStore implements PreferencesStore {
  constructor(private readonly logger: CoreLogger) {}

  async loadPreferences(): Promise<UserPreferences> {
    try {
      const result: Record<string, unknown> =
        await chrome.storage.local.get(PREFERENCES_STORAGE_KEY);
      const raw = result[PREFERENCES_STORAGE_KEY];
      if (raw === undefined) {
        return { ...DEFAULT_USER_PREFERENCES, excludedDomains: [] };
      }

      const validated = validatePreferences(raw);
      if (!validated) {
        this.logger.warn('Invalid stored user preferences; using defaults.');
        return { ...DEFAULT_USER_PREFERENCES, excludedDomains: [] };
      }
      return validated;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown preferences load error';
      this.logger.error(`Failed to load preferences: ${msg}`);
      return { ...DEFAULT_USER_PREFERENCES, excludedDomains: [] };
    }
  }

  async savePreferences(preferences: UserPreferences): Promise<void> {
    const normalized: UserPreferences = {
      ...preferences,
      excludedDomains: Array.from(
        new Set(
          preferences.excludedDomains
            .map((d) => d.trim().toLowerCase())
            .filter((d) => d.length > 0),
        ),
      ),
    };

    await chrome.storage.local.set({
      [PREFERENCES_STORAGE_KEY]: normalized,
    });
  }
}
