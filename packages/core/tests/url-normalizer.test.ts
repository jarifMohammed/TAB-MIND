import { describe, expect, it } from 'vitest';
import { isTrackingQueryParam, normalizeUrl } from '../src/index.js';

describe('URL normalizer', () => {
  it('strips tracking parameters while preserving meaningful query params in sorted order', () => {
    const result = normalizeUrl(
      'HTTPS://Docs.Stripe.com:443/payments//intents/?utm_source=newsletter&tab=api&fbclid=123&q=payment+intent&utm_campaign=launch#overview',
    );

    expect(result.supported).toBe(true);
    expect(result.protocol).toBe('https');
    expect(result.hostname).toBe('docs.stripe.com');
    expect(result.pathname).toBe('/payments/intents');
    expect(result.pathSegments).toEqual(['payments', 'intents']);
    expect(result.queryParams).toEqual({
      q: ['payment intent'],
      tab: ['api'],
    });
    expect(result.normalizedUrl).toBe(
      'https://docs.stripe.com/payments/intents?q=payment+intent&tab=api',
    );
  });

  it('preserves root slash, non-default ports, and SPA hash routes', () => {
    const rootResult = normalizeUrl('http://localhost:3000/');
    expect(rootResult.normalizedUrl).toBe('http://localhost:3000/');

    const spaResult = normalizeUrl('https://app.example.com/#/workspace/42?utm_medium=email');
    expect(spaResult.normalizedUrl).toBe('https://app.example.com/#/workspace/42');
  });

  it('excludes unsupported and restricted protocols', () => {
    for (const badUrl of [
      undefined,
      '',
      'chrome://extensions',
      'about:blank',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'ftp://files.example.com/archive.zip',
      'mailto:user@example.com',
    ]) {
      const res = normalizeUrl(badUrl);
      expect(res.supported).toBe(false);
      expect(res.normalizedUrl).toBe('');
      expect(res.pathSegments).toEqual([]);
    }
  });

  it('recognizes tracking parameters accurately', () => {
    expect(isTrackingQueryParam('utm_source')).toBe(true);
    expect(isTrackingQueryParam('UTM_CONTENT')).toBe(true);
    expect(isTrackingQueryParam('gclid')).toBe(true);
    expect(isTrackingQueryParam('fbclid')).toBe(true);
    expect(isTrackingQueryParam('v')).toBe(false);
    expect(isTrackingQueryParam('q')).toBe(false);
  });
});
