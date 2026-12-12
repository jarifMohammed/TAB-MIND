import type { Workspace } from '@tabmind/core';
import { useState } from 'react';

const COLOR_HEX: Record<string, string> = {
  blue: '#3b82f6',
  cyan: '#06b6d4',
  green: '#10b981',
  purple: '#8b5cf6',
  orange: '#f97316',
  pink: '#ec4899',
  yellow: '#eab308',
  red: '#ef4444',
  grey: '#6b7280',
};

export interface WorkspaceListProps {
  workspaces: readonly Workspace[];
  busy: boolean;
  onRename: (workspaceId: string, newName: string) => Promise<void>;
}

export function WorkspaceList({ workspaces, busy, onRename }: WorkspaceListProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  if (workspaces.length === 0) {
    return (
      <p className="empty-state">
        No active workspaces yet. Open tabs or click &ldquo;Organize open tabs&rdquo; to create
        groups.
      </p>
    );
  }

  return (
    <ul className="workspace-list" aria-label="Current workspaces">
      {workspaces.map((ws) => {
        const isEditing = editingId === ws.id;
        const dotColor = COLOR_HEX[ws.color ?? 'blue'] ?? '#3b82f6';

        return (
          <li key={ws.id} className="workspace-item">
            {isEditing ? (
              <form
                className="rename-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = draftName.trim();
                  if (!trimmed) {
                    return;
                  }
                  void onRename(ws.id, trimmed).then(() => {
                    setEditingId(null);
                  });
                }}
              >
                <input
                  type="text"
                  className="text-input"
                  value={draftName}
                  onChange={(e) => {
                    setDraftName(e.target.value);
                  }}
                  aria-label={`New name for ${ws.name}`}
                  maxLength={48}
                  autoFocus
                />
                <button type="submit" className="btn-small btn-primary" disabled={busy}>
                  Save
                </button>
                <button
                  type="button"
                  className="btn-small"
                  onClick={() => {
                    setEditingId(null);
                  }}
                  disabled={busy}
                >
                  Cancel
                </button>
              </form>
            ) : (
              <div className="workspace-row">
                <div className="workspace-meta">
                  <span
                    className="color-dot"
                    style={{ backgroundColor: dotColor }}
                    aria-hidden="true"
                  />
                  <div className="workspace-text">
                    <span className="workspace-name">{ws.name}</span>
                    <span className="workspace-sub">
                      {ws.category} · {ws.tabIds.length} {ws.tabIds.length === 1 ? 'tab' : 'tabs'}
                      {ws.manuallyManaged ? ' · Manual' : ''}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-small"
                  disabled={busy}
                  onClick={() => {
                    setEditingId(ws.id);
                    setDraftName(ws.name);
                  }}
                >
                  Rename
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
