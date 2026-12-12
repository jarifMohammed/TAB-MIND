import { extractRegistrableDomain } from '../context/domain-extractor.js';
import { isRestrictedUrl } from '../domain/events.js';
import type { BrowserTab } from '../domain/models.js';
import type { BrowserAdapter } from '../ports/browser-adapter.js';
import type { CoreLogger } from '../ports/logger.js';
import {
  createEmptyTabStateSnapshot,
  type TabStateSnapshot,
  type TabStateStore,
  type TrackedTabRecord,
} from '../ports/tab-state-store.js';

export function toTrackedTabRecord(
  tab: BrowserTab,
  now: number,
  loadComplete?: boolean,
): TrackedTabRecord {
  const restricted = tab.restricted ?? isRestrictedUrl(tab.url);
  const safeUrl = restricted ? '' : tab.url;
  const safeDomain = restricted ? '' : tab.domain || extractRegistrableDomain(safeUrl);

  const record: TrackedTabRecord = {
    id: tab.id,
    windowId: tab.windowId ?? -1,
    url: safeUrl,
    title: restricted ? '' : tab.title,
    domain: safeDomain,
    pinned: tab.pinned,
    active: tab.active ?? false,
    restricted,
    updatedAt: now,
  };

  if (tab.existingGroupId !== undefined) {
    record.existingGroupId = tab.existingGroupId;
  }

  if (loadComplete !== undefined) {
    record.loadComplete = loadComplete;
  }

  return record;
}

export function hasTrackedTabChanged(
  existing: TrackedTabRecord | undefined,
  next: TrackedTabRecord,
): boolean {
  if (!existing) {
    return true;
  }

  return (
    existing.windowId !== next.windowId ||
    existing.url !== next.url ||
    existing.title !== next.title ||
    existing.domain !== next.domain ||
    existing.pinned !== next.pinned ||
    existing.active !== next.active ||
    existing.existingGroupId !== next.existingGroupId ||
    existing.restricted !== next.restricted ||
    (next.loadComplete === true && existing.loadComplete !== true)
  );
}

export interface InitializationOptions {
  now?: () => number;
}

/**
 * Reconstructs and reconciles tracked tab state when the extension installs,
 * Chrome starts, or a suspended Manifest V3 service worker wakes up.
 */
export class InitializationService {
  private initializedInWorker = false;
  private inFlight: Promise<TabStateSnapshot> | null = null;
  private readonly pendingColdWakeChangedIds = new Set<number>();
  private readonly now: () => number;

  constructor(
    private readonly browserAdapter: Pick<BrowserAdapter, 'getTabs' | 'getCurrentWindowId'>,
    private readonly stateStore: TabStateStore,
    private readonly logger: CoreLogger,
    options: InitializationOptions = {},
  ) {
    this.now = options.now ?? (() => Date.now());
  }

  /**
   * Ensures state has been reconciled at least once in the current worker lifetime.
   * Safe against concurrent calls and duplicate triggers.
   */
  async ensureInitialized(): Promise<TabStateSnapshot> {
    if (this.initializedInWorker) {
      return this.stateStore.loadSnapshot();
    }
    return this.initialize('worker_wake', false);
  }

  consumeColdWakeChangedTabIds(): number[] {
    if (this.pendingColdWakeChangedIds.size === 0) {
      return [];
    }
    const ids = Array.from(this.pendingColdWakeChangedIds);
    this.pendingColdWakeChangedIds.clear();
    return ids;
  }

  /**
   * Queries live browser tabs and reconciles them against persisted state.
   */
  async initialize(reason: string, force = true): Promise<TabStateSnapshot> {
    if (!force && this.initializedInWorker) {
      return this.stateStore.loadSnapshot();
    }

    if (this.inFlight) {
      return this.inFlight;
    }

    this.inFlight = this.runReconciliation(reason).finally(() => {
      this.inFlight = null;
    });

    return this.inFlight;
  }

  private async runReconciliation(reason: string): Promise<TabStateSnapshot> {
    const timestamp = this.now();
    const [previousSnapshot, liveTabs, currentWindowId] = await Promise.all([
      this.stateStore.loadSnapshot(),
      this.browserAdapter.getTabs(),
      this.browserAdapter.getCurrentWindowId(),
    ]);

    const nextSnapshot = createEmptyTabStateSnapshot();
    nextSnapshot.lastInitializedAt = timestamp;
    nextSnapshot.lastFocusedWindowId = currentWindowId ?? previousSnapshot.lastFocusedWindowId;

    let added = 0;
    let updated = 0;
    let unchanged = 0;

    for (const tab of liveTabs) {
      const existing = previousSnapshot.tabs[tab.id];
      const candidate = toTrackedTabRecord(tab, timestamp, existing ? existing.loadComplete : true);

      if (!existing) {
        nextSnapshot.tabs[tab.id] = candidate;
        added++;
        if (reason === 'worker_wake') {
          this.pendingColdWakeChangedIds.add(tab.id);
        }
      } else if (hasTrackedTabChanged(existing, candidate)) {
        nextSnapshot.tabs[tab.id] = candidate;
        updated++;
        if (reason === 'worker_wake') {
          this.pendingColdWakeChangedIds.add(tab.id);
        }
      } else {
        nextSnapshot.tabs[tab.id] = existing;
        unchanged++;
      }
    }

    const removed = Object.keys(previousSnapshot.tabs).filter(
      (id) => nextSnapshot.tabs[Number(id)] === undefined,
    ).length;

    await this.stateStore.saveSnapshot(nextSnapshot);
    this.initializedInWorker = true;

    this.logger.info(
      `reconciled reason=${reason} total=${String(liveTabs.length)} added=${String(added)} updated=${String(updated)} unchanged=${String(unchanged)} removed=${String(removed)}`,
    );

    return nextSnapshot;
  }
}
