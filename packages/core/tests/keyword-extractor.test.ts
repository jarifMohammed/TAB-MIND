import { describe, expect, it } from 'vitest';
import {
  extractTitleKeywords,
  extractUrlKeywords,
  mergeKeywords,
  normalizeText,
} from '../src/index.js';

describe('keyword extractor and text normalizer', () => {
  it('normalizes Unicode text, whitespace, and casing', () => {
    expect(normalizeText('  Ｐａｙｍｅｎｔ   Intent — Docs \n ')).toBe('payment intent — docs');
    expect(normalizeText(undefined)).toBe('');
  });

  it('extracts meaningful title keywords and splits camelCase and stopwords', () => {
    const keywords = extractTitleKeywords(
      'How to configure PaymentIntent & transaction isolation in PostgreSQL 16',
    );

    expect(keywords).toEqual([
      'configure',
      'payment',
      'intent',
      'transaction',
      'isolation',
      'postgresql',
    ]);
  });

  it('extracts URL path keywords while skipping UUIDs, hex hashes, and file extensions', () => {
    const keywords = extractUrlKeywords([
      'org',
      'payment-service',
      'commit',
      'a1b2c3d4e5f60718293a',
      '550e8400-e29b-41d4-a716-446655440000',
      'checkout_handler.html',
    ]);

    expect(keywords).toEqual(['payment', 'service', 'commit', 'checkout', 'handler']);
  });

  it('merges title and URL keywords without duplicates', () => {
    const merged = mergeKeywords(['stripe', 'payment', 'intent'], ['payment', 'docs', 'api']);
    expect(merged).toEqual(['stripe', 'payment', 'intent', 'docs', 'api']);
  });
});
