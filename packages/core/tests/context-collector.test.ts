import { describe, expect, it } from 'vitest';
import { ContextCollector, type BrowserTab } from '../src/index.js';

function makeTab(overrides: Partial<BrowserTab> = {}): BrowserTab {
  return {
    id: 1,
    windowId: 10,
    url: 'https://docs.stripe.com/payments/payment-intents?utm_source=google&api=2026',
    title: 'Stripe PaymentIntent API Documentation',
    domain: 'stripe.com',
    pinned: false,
    active: true,
    restricted: false,
    ...overrides,
  };
}

describe('ContextCollector', () => {
  it('collects normalized URL, registrable domain, and merged keywords', () => {
    let clock = 1000;
    const collector = new ContextCollector({ now: () => clock });

    const ctx = collector.collect(makeTab());

    expect(ctx.supported).toBe(true);
    expect(ctx.normalizedUrl).toBe('https://docs.stripe.com/payments/payment-intents?api=2026');
    expect(ctx.hostname).toBe('docs.stripe.com');
    expect(ctx.registrableDomain).toBe('stripe.com');
    expect(ctx.subdomain).toBe('docs');
    expect(ctx.keywords).toContain('stripe');
    expect(ctx.keywords).toContain('payment');
    expect(ctx.keywords).toContain('intent');
    expect(ctx.keywords).toContain('intents');
    expect(collector.getCacheSize()).toBe(1);

    // Same normalized URL + title (different tracking param & tabId) hits cache
    clock = 2000;
    const cachedCtx = collector.collect(
      makeTab({
        id: 22,
        windowId: 99,
        pinned: true,
        existingGroupId: 5,
        url: 'https://docs.stripe.com/payments/payment-intents?api=2026&fbclid=xyz',
      }),
    );

    expect(collector.getCacheSize()).toBe(1);
    expect(cachedCtx.collectedAt).toBe(1000); // Reused cached computation
    expect(cachedCtx.tabId).toBe(22);
    expect(cachedCtx.windowId).toBe(99);
    expect(cachedCtx.pinned).toBe(true);
    expect(cachedCtx.existingGroupId).toBe(5);
  });

  it('enforces bounded LRU cache eviction', () => {
    const collector = new ContextCollector({ maxCacheSize: 2 });

    collector.collect(makeTab({ id: 1, url: 'https://example.com/a', title: 'A' }));
    collector.collect(makeTab({ id: 2, url: 'https://example.com/b', title: 'B' }));
    // Touch /a again so /b becomes least-recently used
    collector.collect(makeTab({ id: 1, url: 'https://example.com/a', title: 'A' }));
    // Adding /c should evict /b
    collector.collect(makeTab({ id: 3, url: 'https://example.com/c', title: 'C' }));

    expect(collector.getCacheSize()).toBe(2);

    // Re-collecting /a is still a cache hit (size stays 2)
    collector.collect(makeTab({ id: 4, url: 'https://example.com/a', title: 'A' }));
    expect(collector.getCacheSize()).toBe(2);
  });

  it('returns unsupported context for restricted URLs without caching', () => {
    const collector = new ContextCollector();
    const ctx = collector.collect(
      makeTab({ id: 9, url: 'chrome://extensions', title: 'Extensions', restricted: true }),
    );

    expect(ctx.supported).toBe(false);
    expect(ctx.normalizedUrl).toBe('');
    expect(ctx.keywords).toEqual([]);
    expect(collector.getCacheSize()).toBe(0);
  });
});
