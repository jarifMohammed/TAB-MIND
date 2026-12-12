import type { TabContext } from '../domain/context.js';
import type { BrowserTab } from '../domain/models.js';
import { extractDomainInfo } from './domain-extractor.js';
import {
  extractTitleKeywords,
  extractUrlKeywords,
  mergeKeywords,
  normalizeText,
} from './keyword-extractor.js';
import { normalizeUrl } from './url-normalizer.js';

export interface ContextCollectorOptions {
  maxCacheSize?: number;
  now?: () => number;
}

const DEFAULT_MAX_CACHE_SIZE = 500;

/**
 * Extracts normalized URL, domain, and keyword context from BrowserTab entities
 * and caches previously processed contexts with bounded LRU eviction.
 */
export class ContextCollector {
  private readonly cache = new Map<string, TabContext>();
  private readonly maxCacheSize: number;
  private readonly now: () => number;

  constructor(options: ContextCollectorOptions = {}) {
    this.maxCacheSize = Math.max(1, options.maxCacheSize ?? DEFAULT_MAX_CACHE_SIZE);
    this.now = options.now ?? (() => Date.now());
  }

  collect(tab: BrowserTab): TabContext {
    const urlInfo = normalizeUrl(tab.url);
    if (!urlInfo.supported) {
      return this.buildUnsupportedContext(tab);
    }

    const normalizedTitle = normalizeText(tab.title);
    const normalizedSnippet = normalizeText(tab.pageSnippet);
    const cacheKey = `${urlInfo.normalizedUrl}\u0000${normalizedTitle}\u0000${normalizedSnippet}`;
    const cached = this.cache.get(cacheKey);

    if (cached) {
      // Refresh LRU order and bind tab-specific mutable attributes
      this.cache.delete(cacheKey);
      this.cache.set(cacheKey, cached);
      return this.bindTabMetadata(cached, tab);
    }

    const domainInfo = extractDomainInfo(urlInfo.hostname);
    const titleKeywords = extractTitleKeywords(tab.title);
    const subdomainKeywords = extractTitleKeywords(domainInfo.subdomain, 6);
    const urlKeywords = extractUrlKeywords(urlInfo.pathSegments);
    const snippetKeywords = normalizedSnippet ? extractTitleKeywords(normalizedSnippet, 20) : [];
    const keywords = mergeKeywords(
      mergeKeywords(titleKeywords, [...subdomainKeywords, ...urlKeywords]),
      snippetKeywords,
    );

    const context: TabContext = {
      tabId: tab.id,
      windowId: tab.windowId ?? -1,
      supported: true,
      normalizedUrl: urlInfo.normalizedUrl,
      hostname: domainInfo.hostname,
      registrableDomain: domainInfo.registrableDomain,
      subdomain: domainInfo.subdomain,
      pathSegments: urlInfo.pathSegments,
      normalizedTitle,
      titleKeywords,
      urlKeywords,
      ...(snippetKeywords.length > 0 ? { snippetKeywords } : {}),
      keywords,
      ...(normalizedSnippet ? { pageSnippet: normalizedSnippet } : {}),
      ...(tab.openerTabId !== undefined ? { openerTabId: tab.openerTabId } : {}),
      pinned: tab.pinned,
      collectedAt: this.now(),
    };

    if (tab.existingGroupId !== undefined) {
      context.existingGroupId = tab.existingGroupId;
    }

    this.setCache(cacheKey, context);
    return context;
  }

  getCacheSize(): number {
    return this.cache.size;
  }

  clearCache(): void {
    this.cache.clear();
  }

  private setCache(key: string, value: TabContext): void {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxCacheSize) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, value);
  }

  private bindTabMetadata(cached: TabContext, tab: BrowserTab): TabContext {
    const rebound: TabContext = {
      ...cached,
      tabId: tab.id,
      windowId: tab.windowId ?? -1,
      pinned: tab.pinned,
    };

    if (tab.existingGroupId !== undefined) {
      rebound.existingGroupId = tab.existingGroupId;
    } else {
      Reflect.deleteProperty(rebound, 'existingGroupId');
    }

    return rebound;
  }

  private buildUnsupportedContext(tab: BrowserTab): TabContext {
    const context: TabContext = {
      tabId: tab.id,
      windowId: tab.windowId ?? -1,
      supported: false,
      normalizedUrl: '',
      hostname: '',
      registrableDomain: '',
      subdomain: '',
      pathSegments: [],
      normalizedTitle: '',
      titleKeywords: [],
      urlKeywords: [],
      keywords: [],
      pinned: tab.pinned,
      collectedAt: this.now(),
    };

    if (tab.existingGroupId !== undefined) {
      context.existingGroupId = tab.existingGroupId;
    }

    return context;
  }
}
