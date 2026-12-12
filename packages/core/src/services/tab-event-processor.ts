import type {
  BrowserEvent,
  TabActivatedEvent,
  TabRemovedEvent,
  WindowFocusedEvent,
} from '../domain/events.js';
import type { BrowserTab } from '../domain/models.js';
import type { CoreLogger } from '../ports/logger.js';
import type { TabStateSnapshot, TabStateStore } from '../ports/tab-state-store.js';
import {
  hasTrackedTabChanged,
  toTrackedTabRecord,
  type InitializationService,
} from './initialization-service.js';

export interface BatchProcessResult {
  upsertedTabIds: number[];
  removedTabIds: number[];
  activatedTabs: Array<{ tabId: number; windowId: number }>;
  windowFocusedId: number | null | undefined;
  persisted: boolean;
}

export interface TabEventProcessorOptions {
  debounceMs?: number;
  now?: () => number;
  onBatchProcessed?: (
    result: BatchProcessResult,
    snapshot: TabStateSnapshot,
  ) => void | Promise<void>;
}

const DEFAULT_DEBOUNCE_MS = 150;

/**
 * Coalesces, debounces, and idempotently persists bursts of browser tab events
 * so expensive downstream work (classification/grouping) never runs on every raw callback.
 */
export class TabEventProcessor {
  private readonly pendingUpserts = new Map<number, { tab: BrowserTab; loadComplete?: boolean }>();
  private readonly pendingRemovals = new Map<number, TabRemovedEvent>();
  private readonly pendingActivations = new Map<number, TabActivatedEvent>();
  private pendingWindowFocus: WindowFocusedEvent | null = null;

  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private inFlightFlush: Promise<BatchProcessResult> | null = null;
  private readonly debounceMs: number;
  private readonly now: () => number;
  private readonly onBatchProcessed: TabEventProcessorOptions['onBatchProcessed'];

  constructor(
    private readonly initializationService: InitializationService,
    private readonly stateStore: TabStateStore,
    private readonly logger: CoreLogger,
    options: TabEventProcessorOptions = {},
  ) {
    this.debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;
    this.now = options.now ?? (() => Date.now());
    this.onBatchProcessed = options.onBatchProcessed;
  }

  enqueue(event: BrowserEvent): void {
    switch (event.type) {
      case 'tab_created':
        this.pendingRemovals.delete(event.tab.id);
        this.pendingUpserts.set(event.tab.id, { tab: event.tab });
        this.logger.info(
          `queued type=tab_created tabId=${String(event.tab.id)} windowId=${String(event.tab.windowId ?? -1)} restricted=${String(Boolean(event.tab.restricted))}`,
        );
        break;

      case 'tab_updated':
        if (!this.pendingRemovals.has(event.tabId)) {
          const prev = this.pendingUpserts.get(event.tabId);
          const loadComplete =
            event.status === 'complete' || (prev?.loadComplete && prev.tab.url === event.tab.url);
          this.pendingUpserts.set(event.tabId, {
            tab: event.tab,
            ...(loadComplete ? { loadComplete: true } : {}),
          });
        }
        this.logger.info(
          `queued type=tab_updated tabId=${String(event.tabId)} status=${event.status ?? 'unknown'} restricted=${String(Boolean(event.tab.restricted))}`,
        );
        break;

      case 'tab_activated':
        if (!this.pendingRemovals.has(event.tabId)) {
          this.pendingActivations.set(event.windowId, event);
        }
        this.logger.info(
          `queued type=tab_activated tabId=${String(event.tabId)} windowId=${String(event.windowId)}`,
        );
        break;

      case 'tab_removed':
        this.pendingUpserts.delete(event.tabId);
        for (const [winId, activation] of this.pendingActivations.entries()) {
          if (activation.tabId === event.tabId) {
            this.pendingActivations.delete(winId);
          }
        }
        this.pendingRemovals.set(event.tabId, event);
        this.logger.info(
          `queued type=tab_removed tabId=${String(event.tabId)} windowId=${String(event.windowId)} windowClosing=${String(event.isWindowClosing)}`,
        );
        break;

      case 'window_focused':
        this.pendingWindowFocus = event;
        this.logger.info(
          `queued type=window_focused windowId=${event.windowId === null ? 'none' : String(event.windowId)}`,
        );
        break;
    }

    this.scheduleFlush();
  }

  getPendingCount(): number {
    return (
      this.pendingUpserts.size +
      this.pendingRemovals.size +
      this.pendingActivations.size +
      (this.pendingWindowFocus ? 1 : 0)
    );
  }

  /**
   * Immediately flushes any pending debounced events. Useful in tests and shutdown hooks.
   */
  async flushNow(): Promise<BatchProcessResult> {
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

    if (this.inFlightFlush) {
      await this.inFlightFlush;
      if (this.getPendingCount() === 0) {
        return {
          upsertedTabIds: [],
          removedTabIds: [],
          activatedTabs: [],
          windowFocusedId: undefined,
          persisted: false,
        };
      }
    }

    const flushPromise = this.executeFlush().finally(() => {
      this.inFlightFlush = null;
      if (this.getPendingCount() > 0) {
        this.scheduleFlush();
      }
    });

    this.inFlightFlush = flushPromise;
    return flushPromise;
  }

  private scheduleFlush(): void {
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
    }

    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.flushNow().catch((err: unknown) => {
        const message = err instanceof Error ? err.message : 'Unknown batch flush error';
        this.logger.error(`batch_flush_failed error=${message}`);
      });
    }, this.debounceMs);
  }

  private async executeFlush(): Promise<BatchProcessResult> {
    const upserts = Array.from(this.pendingUpserts.values());
    const removals = Array.from(this.pendingRemovals.values());
    const activations = Array.from(this.pendingActivations.values());
    const windowFocus = this.pendingWindowFocus;

    this.pendingUpserts.clear();
    this.pendingRemovals.clear();
    this.pendingActivations.clear();
    this.pendingWindowFocus = null;

    if (
      upserts.length === 0 &&
      removals.length === 0 &&
      activations.length === 0 &&
      windowFocus === null
    ) {
      return {
        upsertedTabIds: [],
        removedTabIds: [],
        activatedTabs: [],
        windowFocusedId: undefined,
        persisted: false,
      };
    }

    await this.initializationService.ensureInitialized();
    const coldWakeChanged = new Set(this.initializationService.consumeColdWakeChangedTabIds());
    const snapshot = await this.stateStore.loadSnapshot();
    const timestamp = this.now();

    let mutated = false;
    const upsertedTabIds: number[] = [];
    const removedTabIds: number[] = [];
    const activatedTabs: Array<{ tabId: number; windowId: number }> = [];

    for (const removal of removals) {
      if (snapshot.tabs[removal.tabId] !== undefined) {
        Reflect.deleteProperty(snapshot.tabs, removal.tabId);
        removedTabIds.push(removal.tabId);
        mutated = true;
      }
    }

    for (const { tab, loadComplete } of upserts) {
      const candidate = toTrackedTabRecord(tab, timestamp, loadComplete);
      const existing = snapshot.tabs[tab.id];
      if (hasTrackedTabChanged(existing, candidate)) {
        snapshot.tabs[tab.id] = candidate;
        upsertedTabIds.push(tab.id);
        mutated = true;
      } else if (coldWakeChanged.has(tab.id)) {
        upsertedTabIds.push(tab.id);
      }
    }

    for (const activation of activations) {
      let activationMutated = false;
      for (const record of Object.values(snapshot.tabs)) {
        if (record.windowId !== activation.windowId) {
          continue;
        }
        const shouldBeActive = record.id === activation.tabId;
        if (record.active !== shouldBeActive) {
          record.active = shouldBeActive;
          record.updatedAt = timestamp;
          activationMutated = true;
        }
      }
      if (activationMutated) {
        activatedTabs.push({ tabId: activation.tabId, windowId: activation.windowId });
        mutated = true;
      }
    }

    let windowFocusedId: number | null | undefined = undefined;
    if (windowFocus !== null && snapshot.lastFocusedWindowId !== windowFocus.windowId) {
      snapshot.lastFocusedWindowId = windowFocus.windowId;
      windowFocusedId = windowFocus.windowId;
      mutated = true;
    }

    if (mutated) {
      await this.stateStore.saveSnapshot(snapshot);
    }

    const result: BatchProcessResult = {
      upsertedTabIds,
      removedTabIds,
      activatedTabs,
      windowFocusedId,
      persisted: mutated,
    };

    this.logger.info(
      `flushed upserts=${String(upsertedTabIds.length)} removals=${String(removedTabIds.length)} activations=${String(activatedTabs.length)} persisted=${String(mutated)}`,
    );

    if (this.onBatchProcessed) {
      await this.onBatchProcessed(result, snapshot);
    }

    return result;
  }
}
