import type { CoordinatorSnapshot, UserPreferences } from '@tabmind/core';
import { useCallback, useEffect, useState } from 'react';
import { APP_NAME, APP_VERSION } from '../shared/constants.js';
import type { PopupRequest } from '../shared/messages.js';
import { ManualAssignSection } from './components/ManualAssignSection.js';
import { SettingsSection } from './components/SettingsSection.js';
import { WorkspaceList } from './components/WorkspaceList.js';
import { sendPopupRequest } from './popup-client.js';
import './App.css';

export function App() {
  const [snapshot, setSnapshot] = useState<CoordinatorSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runAction = useCallback(async (request: PopupRequest) => {
    setBusy(true);
    setError(null);
    try {
      const res = await sendPopupRequest(request);
      if (res.ok) {
        setSnapshot(res.snapshot);
      } else {
        setError(res.error);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Communication with service worker failed');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void runAction({ type: 'GET_SNAPSHOT' });
  }, [runAction]);

  const preferences = snapshot?.preferences;

  return (
    <main className="popup-shell">
      <header className="popup-header">
        <div className="popup-title-row">
          <div>
            <h1 className="popup-title">{APP_NAME}</h1>
            <p className="popup-subtitle">Local-first context tab organizer</p>
          </div>
          <span className="popup-version">v{APP_VERSION}</span>
        </div>

        {preferences && (
          <div className="auto-toggle-card">
            <label className="switch-label">
              <span>Automatic grouping</span>
              <input
                type="checkbox"
                checked={preferences.automaticGrouping}
                disabled={busy}
                onChange={(e) => {
                  void runAction({
                    type: 'UPDATE_PREFERENCES',
                    preferences: { automaticGrouping: e.target.checked },
                  });
                }}
              />
            </label>
            <button
              type="button"
              className="btn-small btn-primary"
              disabled={busy}
              onClick={() => {
                void runAction({ type: 'REORGANIZE_ALL' });
              }}
            >
              Organize open tabs
            </button>
          </div>
        )}
      </header>

      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      {!snapshot ? (
        <p className="empty-state">Loading workspaces…</p>
      ) : (
        <>
          <section className="panel" aria-label="Workspaces">
            <div className="panel-header">
              <h2 className="panel-title">Workspaces ({snapshot.workspaces.length})</h2>
            </div>
            <WorkspaceList
              workspaces={snapshot.workspaces}
              busy={busy}
              onRename={async (workspaceId, newName) => {
                await runAction({ type: 'RENAME_WORKSPACE', workspaceId, newName });
              }}
            />
          </section>

          <section className="panel" aria-label="Manual assignment">
            <div className="panel-header">
              <h2 className="panel-title">Manual Assignment</h2>
            </div>
            <ManualAssignSection
              tabs={snapshot.tabs}
              workspaces={snapshot.workspaces}
              assignments={snapshot.assignments}
              busy={busy}
              onAssign={async (params) => {
                await runAction({ type: 'ASSIGN_TAB', ...params });
              }}
              onUngroup={async (tabId) => {
                await runAction({ type: 'UNGROUP_TAB', tabId });
              }}
            />
          </section>

          <section className="panel" aria-label="Settings and privacy">
            <div className="panel-header">
              <h2 className="panel-title">Settings</h2>
            </div>
            <SettingsSection
              preferences={snapshot.preferences}
              busy={busy}
              onUpdatePreferences={async (partial: Partial<UserPreferences>) => {
                await runAction({ type: 'UPDATE_PREFERENCES', preferences: partial });
              }}
              onClearData={async () => {
                await runAction({ type: 'CLEAR_WORKSPACE_DATA' });
              }}
            />
          </section>
        </>
      )}
    </main>
  );
}
