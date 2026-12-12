/**
 * Domain models for Phase 2 Context Collection.
 * Pure TypeScript, independent of Chrome APIs.
 */

export interface NormalizedUrlInfo {
  /** Original raw URL string (empty if unsupported/restricted). */
  rawUrl: string;
  /** Canonicalized URL with tracking params stripped and remaining params sorted. */
  normalizedUrl: string;
  /** URL scheme without trailing colon (e.g. "http" | "https"). */
  protocol: string;
  /** Lowercase full hostname (e.g. "docs.stripe.com"). */
  hostname: string;
  /** Normalized pathname (e.g. "/payments" or "/"). */
  pathname: string;
  /** Meaningful path segments after splitting on "/". */
  pathSegments: string[];
  /** Preserved non-tracking query parameters sorted deterministically. */
  queryParams: Record<string, string[]>;
  /** Whether the URL uses a supported HTTP/HTTPS protocol. */
  supported: boolean;
}

export interface DomainInfo {
  /** Lowercase full hostname (e.g. "docs.stripe.com"). */
  hostname: string;
  /** Public-suffix-aware registrable domain (e.g. "stripe.com", "bbc.co.uk"). */
  registrableDomain: string;
  /** Subdomain portion (e.g. "docs" or "api.v2"), empty string if apex. */
  subdomain: string;
  /** Public suffix (e.g. "com", "co.uk"), empty for localhost or IPs. */
  publicSuffix: string;
  /** True when the hostname is an IPv4/IPv6 address. */
  isIp: boolean;
  /** True when hostname is localhost or a local loopback host. */
  isLocalhost: boolean;
}

export interface TabContext {
  tabId: number;
  windowId: number;
  supported: boolean;
  normalizedUrl: string;
  hostname: string;
  registrableDomain: string;
  subdomain: string;
  pathSegments: string[];
  normalizedTitle: string;
  titleKeywords: string[];
  urlKeywords: string[];
  snippetKeywords?: string[];
  keywords: string[];
  pageSnippet?: string;
  openerTabId?: number;
  existingGroupId?: number;
  pinned: boolean;
  collectedAt: number;
}
