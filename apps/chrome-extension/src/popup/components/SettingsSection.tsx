import type { UserPreferences } from '@tabmind/core';
import { useState } from 'react';

export interface SettingsSectionProps {
  preferences: UserPreferences;
  busy: boolean;
  onUpdatePreferences: (partial: Partial<UserPreferences>) => Promise<void>;
  onClearData: () => Promise<void>;
}

export function SettingsSection({
  preferences,
  busy,
  onUpdatePreferences,
  onClearData,
}: SettingsSectionProps) {
  const [domainInput, setDomainInput] = useState('');

  const addExcludedDomain = () => {
    const cleaned = domainInput
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '');
    if (!cleaned || preferences.excludedDomains.includes(cleaned)) {
      setDomainInput('');
      return;
    }
    void onUpdatePreferences({
      excludedDomains: [...preferences.excludedDomains, cleaned],
    }).then(() => {
      setDomainInput('');
    });
  };

  return (
    <div className="panel-body">
      <div className="setting-row">
        <label className="field-label" htmlFor="confidence-select">
          Confidence threshold
        </label>
        <select
          id="confidence-select"
          className="select-input compact-select"
          value={preferences.minimumConfidence}
          disabled={busy}
          onChange={(e) => {
            void onUpdatePreferences({ minimumConfidence: Number(e.target.value) });
          }}
        >
          <option value={0.6}>0.60 (More grouping)</option>
          <option value={0.75}>0.75 (Balanced)</option>
          <option value={0.85}>0.85 (Recommended)</option>
          <option value={0.9}>0.90 (Conservative)</option>
        </select>
      </div>

      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={preferences.preserveManualGroups}
          disabled={busy}
          onChange={(e) => {
            void onUpdatePreferences({ preserveManualGroups: e.target.checked });
          }}
        />
        <span>Preserve manual group overrides</span>
      </label>

      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={preferences.allowSemanticClassification}
          disabled={busy}
          onChange={(e) => {
            void onUpdatePreferences({ allowSemanticClassification: e.target.checked });
          }}
        />
        <span>Local AI semantic matching (all-MiniLM-L6-v2)</span>
      </label>

      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={preferences.allowPageSnippetExtraction !== false}
          disabled={busy}
          onChange={(e) => {
            void onUpdatePreferences({ allowPageSnippetExtraction: e.target.checked });
          }}
        />
        <span>Read visible page snippets for unclear tabs</span>
      </label>

      <div className="excluded-block">
        <label className="field-label" htmlFor="exclude-domain-input">
          Excluded domains
        </label>
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            addExcludedDomain();
          }}
        >
          <input
            id="exclude-domain-input"
            type="text"
            className="text-input"
            placeholder="e.g. youtube.com"
            value={domainInput}
            onChange={(e) => {
              setDomainInput(e.target.value);
            }}
          />
          <button type="submit" className="btn-small" disabled={busy}>
            Exclude
          </button>
        </form>

        {preferences.excludedDomains.length > 0 && (
          <ul className="chip-list" aria-label="Excluded domains">
            {preferences.excludedDomains.map((domain) => (
              <li key={domain} className="chip">
                <span>{domain}</span>
                <button
                  type="button"
                  className="chip-remove"
                  aria-label={`Remove ${domain}`}
                  disabled={busy}
                  onClick={() => {
                    void onUpdatePreferences({
                      excludedDomains: preferences.excludedDomains.filter((d) => d !== domain),
                    });
                  }}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="danger-row">
        <button
          type="button"
          className="btn-small btn-danger"
          disabled={busy}
          onClick={() => {
            void onClearData();
          }}
        >
          Clear local workspace data
        </button>
      </div>
    </div>
  );
}
