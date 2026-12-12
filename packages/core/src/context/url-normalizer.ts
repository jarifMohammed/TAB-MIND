import type { NormalizedUrlInfo } from '../domain/context.js';
import { isRestrictedUrl } from '../domain/events.js';

/**
 * Well-known marketing, analytics, and attribution query parameters that do not
 * distinguish page task or content. Meaningful params (e.g. `v`, `q`, `id`, `tab`, `page`)
 * are explicitly preserved.
 */
const TRACKING_QUERY_PARAMS = new Set([
  'fbclid',
  'gclid',
  'gbraid',
  'wbraid',
  'dclid',
  'msclkid',
  'yclid',
  'twclid',
  'igshid',
  'mc_cid',
  'mc_eid',
  'mkt_tok',
  'vero_id',
  'oly_enc_id',
  'oly_anon_id',
  '_hsenc',
  '_hsmi',
  'hsctatracking',
  'ref_src',
  'ref_url',
  'spm',
  'scid',
  'si',
  'icid',
  'rb_clickid',
  's_cid',
  'trk',
  'trkinfo',
]);

const TRACKING_PREFIXES = ['utm_', 'ga_', 'pk_', 'mtm_', 'hsa_'];

export function isTrackingQueryParam(paramName: string): boolean {
  const lower = paramName.toLowerCase();
  if (TRACKING_QUERY_PARAMS.has(lower)) {
    return true;
  }
  return TRACKING_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

function emptyNormalizedUrl(rawUrl: string): NormalizedUrlInfo {
  return {
    rawUrl,
    normalizedUrl: '',
    protocol: '',
    hostname: '',
    pathname: '',
    pathSegments: [],
    queryParams: {},
    supported: false,
  };
}

function filterAndSortSearchParams(searchParams: URLSearchParams): {
  queryString: string;
  queryParams: Record<string, string[]>;
} {
  const keptPairs: Array<[string, string]> = [];
  const queryParams: Record<string, string[]> = {};

  for (const [key, value] of searchParams.entries()) {
    if (isTrackingQueryParam(key)) {
      continue;
    }
    keptPairs.push([key, value]);
  }

  keptPairs.sort(([aKey, aVal], [bKey, bVal]) => {
    const keyCmp = aKey.localeCompare(bKey);
    return keyCmp !== 0 ? keyCmp : aVal.localeCompare(bVal);
  });

  const cleanParams = new URLSearchParams();
  for (const [key, value] of keptPairs) {
    cleanParams.append(key, value);
    const existing = queryParams[key] ?? [];
    existing.push(value);
    queryParams[key] = existing;
  }

  return {
    queryString: cleanParams.toString(),
    queryParams,
  };
}

function normalizeSpaHash(rawHash: string): string {
  if (!rawHash.startsWith('#/')) {
    return '';
  }

  const queryIndex = rawHash.indexOf('?');
  if (queryIndex === -1) {
    return rawHash;
  }

  const routePart = rawHash.slice(0, queryIndex);
  const rawHashQuery = rawHash.slice(queryIndex + 1);
  const { queryString } = filterAndSortSearchParams(new URLSearchParams(rawHashQuery));
  return queryString ? `${routePart}?${queryString}` : routePart;
}

/**
 * Normalizes HTTP/HTTPS URLs while preserving meaningful paths and query parameters.
 * Excludes unsupported or restricted schemes (`chrome://`, `about:`, `file://`, etc.).
 */
export function normalizeUrl(rawUrl: string | undefined): NormalizedUrlInfo {
  const safeRaw = rawUrl ?? '';
  if (isRestrictedUrl(safeRaw)) {
    return emptyNormalizedUrl(safeRaw);
  }

  let parsed: URL;
  try {
    parsed = new URL(safeRaw.trim());
  } catch {
    return emptyNormalizedUrl(safeRaw);
  }

  const protocol = parsed.protocol.replace(/:$/, '').toLowerCase();
  const hostname = parsed.hostname.toLowerCase();

  // Strip default ports (:80 for http, :443 for https)
  if (
    (protocol === 'http' && parsed.port === '80') ||
    (protocol === 'https' && parsed.port === '443')
  ) {
    parsed.port = '';
  }

  // Collapse duplicate slashes and trim trailing slash on non-root paths
  let pathname = parsed.pathname.replace(/\/{2,}/g, '/');
  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1);
  }
  if (pathname.length === 0) {
    pathname = '/';
  }

  const pathSegments = pathname
    .split('/')
    .map((segment) => {
      try {
        return decodeURIComponent(segment).trim();
      } catch {
        return segment.trim();
      }
    })
    .filter((segment) => segment.length > 0);

  const { queryString, queryParams } = filterAndSortSearchParams(parsed.searchParams);
  const portSuffix = parsed.port ? `:${parsed.port}` : '';
  const hash = normalizeSpaHash(parsed.hash);

  const normalizedUrl = `${protocol}://${hostname}${portSuffix}${pathname}${queryString ? `?${queryString}` : ''}${hash}`;

  return {
    rawUrl: safeRaw,
    normalizedUrl,
    protocol,
    hostname,
    pathname,
    pathSegments,
    queryParams,
    supported: true,
  };
}
