import { parse } from 'tldts';
import type { DomainInfo } from '../domain/context.js';
import { isRestrictedUrl } from '../domain/events.js';

const LOCALHOST_NAMES = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function stripWwwPrefix(subdomain: string): string {
  if (subdomain === 'www') {
    return '';
  }
  if (subdomain.startsWith('www.')) {
    return subdomain.slice(4);
  }
  return subdomain;
}

/**
 * Extracts a public-suffix-aware registrable domain and subdomain from a URL or hostname.
 * Uses Mozilla Public Suffix List rules via `tldts` so multi-part suffixes (e.g. `.co.uk`)
 * and subdomains (e.g. `docs.stripe.com` -> `stripe.com`) are handled accurately.
 */
export function extractDomainInfo(urlOrHostname: string | undefined): DomainInfo {
  if (!urlOrHostname || urlOrHostname.trim().length === 0) {
    return {
      hostname: '',
      registrableDomain: '',
      subdomain: '',
      publicSuffix: '',
      isIp: false,
      isLocalhost: false,
    };
  }

  const trimmed = urlOrHostname.trim();
  const looksLikeUrl = trimmed.includes('://');
  if (looksLikeUrl && isRestrictedUrl(trimmed)) {
    return {
      hostname: '',
      registrableDomain: '',
      subdomain: '',
      publicSuffix: '',
      isIp: false,
      isLocalhost: false,
    };
  }

  const parsed = parse(trimmed, { allowPrivateDomains: false });
  const hostname = (parsed.hostname ?? '').toLowerCase();
  const isIp = Boolean(parsed.isIp);
  const isLocalhost = LOCALHOST_NAMES.has(hostname) || hostname.endsWith('.localhost');

  if (!hostname) {
    return {
      hostname: '',
      registrableDomain: '',
      subdomain: '',
      publicSuffix: '',
      isIp: false,
      isLocalhost: false,
    };
  }

  if (isIp || isLocalhost) {
    return {
      hostname,
      registrableDomain: hostname,
      subdomain: '',
      publicSuffix: '',
      isIp,
      isLocalhost,
    };
  }

  const registrableDomain = (parsed.domain ?? hostname).toLowerCase();
  const rawSubdomain = (parsed.subdomain ?? '').toLowerCase();
  const subdomain = stripWwwPrefix(rawSubdomain);
  const publicSuffix = (parsed.publicSuffix ?? '').toLowerCase();

  return {
    hostname,
    registrableDomain,
    subdomain,
    publicSuffix,
    isIp: false,
    isLocalhost: false,
  };
}

/**
 * Convenience helper returning the public-suffix-aware registrable domain
 * (or hostname for localhost/IPs, or empty string for unsupported URLs).
 */
export function extractRegistrableDomain(urlOrHostname: string | undefined): string {
  return extractDomainInfo(urlOrHostname).registrableDomain;
}
