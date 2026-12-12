import { describe, expect, it } from 'vitest';
import { extractDomainInfo, extractRegistrableDomain } from '../src/index.js';

describe('public-suffix domain extractor', () => {
  it('handles multi-part public suffixes like .co.uk and .com.au', () => {
    const bbc = extractDomainInfo('https://www.bbc.co.uk/news/technology');
    expect(bbc).toEqual({
      hostname: 'www.bbc.co.uk',
      registrableDomain: 'bbc.co.uk',
      subdomain: '',
      publicSuffix: 'co.uk',
      isIp: false,
      isLocalhost: false,
    });

    const au = extractDomainInfo('https://shop.example.com.au/cart');
    expect(au.registrableDomain).toBe('example.com.au');
    expect(au.subdomain).toBe('shop');
    expect(au.publicSuffix).toBe('com.au');
  });

  it('links apex and subdomain URLs to the same registrable domain', () => {
    const docs = extractDomainInfo('https://docs.stripe.com/payments');
    const apex = extractDomainInfo('https://stripe.com/docs/payments');

    expect(docs.registrableDomain).toBe('stripe.com');
    expect(apex.registrableDomain).toBe('stripe.com');
    expect(docs.subdomain).toBe('docs');
    expect(apex.subdomain).toBe('');
  });

  it('handles localhost, IP addresses, and restricted URLs safely', () => {
    const local = extractDomainInfo('http://localhost:5173/popup.html');
    expect(local.registrableDomain).toBe('localhost');
    expect(local.isLocalhost).toBe(true);

    const ip = extractDomainInfo('http://127.0.0.1:8080/health');
    expect(ip.registrableDomain).toBe('127.0.0.1');
    expect(ip.isIp).toBe(true);

    expect(extractRegistrableDomain('chrome://settings')).toBe('');
    expect(extractRegistrableDomain(undefined)).toBe('');
  });
});
