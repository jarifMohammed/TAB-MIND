import type { BrowserTab, Workspace } from '@tabmind/core';
import { useEffect, useState } from 'react';

export interface ManualAssignSectionProps {
  tabs: readonly BrowserTab[];
  workspaces: readonly Workspace[];
  assignments: Record<number, { workspaceId: string; source: 'auto' | 'manual' }>;
  busy: boolean;
  onAssign: (params: {
    tabId: number;
    workspaceId?: string;
    newWorkspaceName?: string;
  }) => Promise<void>;
  onUngroup: (tabId: number) => Promise<void>;
}

const NEW_WORKSPACE_SENTINEL = '__new__';

export function ManualAssignSection({
  tabs,
  workspaces,
  assignments,
  busy,
  onAssign,
  onUngroup,
}: ManualAssignSectionProps) {
  const eligibleTabs = tabs.filter((t) => !t.restricted);
  const activeTab = eligibleTabs.find((t) => t.active) ?? eligibleTabs[0];

  const [selectedTabId, setSelectedTabId] = useState<number>(activeTab?.id ?? -1);
  const [targetWorkspaceId, setTargetWorkspaceId] = useState<string>(
    workspaces[0]?.id ?? NEW_WORKSPACE_SENTINEL,
  );
  const [newWorkspaceName, setNewWorkspaceName] = useState('');

  useEffect(() => {
    if (!eligibleTabs.some((t) => t.id === selectedTabId)) {
      setSelectedTabId(activeTab?.id ?? -1);
    }
  }, [eligibleTabs, selectedTabId, activeTab]);

  useEffect(() => {
    if (
      targetWorkspaceId !== NEW_WORKSPACE_SENTINEL &&
      !workspaces.some((w) => w.id === targetWorkspaceId)
    ) {
      setTargetWorkspaceId(workspaces[0]?.id ?? NEW_WORKSPACE_SENTINEL);
    }
  }, [workspaces, targetWorkspaceId]);

  if (eligibleTabs.length === 0) {
    return <p className="empty-state">No standard HTTP/HTTPS tabs currently open.</p>;
  }

  const currentAssignment = assignments[selectedTabId];

  return (
    <div className="panel-body">
      <label className="field-label" htmlFor="tab-select">
        Tab
      </label>
      <select
        id="tab-select"
        className="select-input"
        value={selectedTabId}
        onChange={(e) => {
          setSelectedTabId(Number(e.target.value));
        }}
      >
        {eligibleTabs.map((tab) => (
          <option key={tab.id} value={tab.id}>
            {tab.domain || 'tab'} — {(tab.title || tab.url).slice(0, 42)}
          </option>
        ))}
      </select>

      <label className="field-label" htmlFor="workspace-select">
        Assign to workspace
      </label>
      <select
        id="workspace-select"
        className="select-input"
        value={targetWorkspaceId}
        onChange={(e) => {
          setTargetWorkspaceId(e.target.value);
        }}
      >
        {workspaces.map((ws) => (
          <option key={ws.id} value={ws.id}>
            {ws.name} ({ws.tabIds.length})
          </option>
        ))}
        <option value={NEW_WORKSPACE_SENTINEL}>+ New custom workspace...</option>
      </select>

      {targetWorkspaceId === NEW_WORKSPACE_SENTINEL && (
        <input
          type="text"
          className="text-input"
          placeholder="Workspace name (e.g. Payment Integration)"
          value={newWorkspaceName}
          onChange={(e) => {
            setNewWorkspaceName(e.target.value);
          }}
          aria-label="New workspace name"
          maxLength={48}
        />
      )}

      <div className="button-row">
        <button
          type="button"
          className="btn-small btn-primary"
          disabled={
            busy ||
            selectedTabId < 0 ||
            (targetWorkspaceId === NEW_WORKSPACE_SENTINEL && newWorkspaceName.trim().length === 0)
          }
          onClick={() => {
            if (targetWorkspaceId === NEW_WORKSPACE_SENTINEL) {
              const name = newWorkspaceName.trim();
              if (!name) {
                return;
              }
              void onAssign({ tabId: selectedTabId, newWorkspaceName: name }).then(() => {
                setNewWorkspaceName('');
              });
            } else {
              void onAssign({ tabId: selectedTabId, workspaceId: targetWorkspaceId });
            }
          }}
        >
          Assign Tab
        </button>

        {currentAssignment && (
          <button
            type="button"
            className="btn-small"
            disabled={busy}
            onClick={() => {
              void onUngroup(selectedTabId);
            }}
          >
            Ungroup
          </button>
        )}
      </div>
    </div>
  );
}
