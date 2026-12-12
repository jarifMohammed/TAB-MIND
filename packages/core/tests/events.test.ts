import { describe, expect, it } from 'vitest';
import { extractBasicHostname, isRestrictedUrl } from '../src/index.js';

describe('restricted URL and hostname helpers', () => {
  it('identifies missing, malformed, and restricted URLs safely', () => {
    expect(isRestrictedUrl(undefined)).toBe(true);
    expect(isRestrictedUrl('')).toBe(true);
    expect(isRestrictedUrl('   ')).toBe(true);
    expect(isRestrictedUrl('not-a-url')).toBe(true);
    expect(isRestrictedUrl('chrome://extensions')).toBe(true);
    expect(isRestrictedUrl('chrome-extension://abcdef/popup.html')).toBe(true);
    expect(isRestrictedUrl('about:blank')).toBe(true);
    expect(isRestrictedUrl('devtools://devtools/bundled/inspector.html')).toBe(true);
    expect(isRestrictedUrl('edge://settings')).toBe(true);
    expect(isRestrictedUrl('file:///home/user/test.html')).toBe(true);
  });

  it('allows http and https URLs and extracts lowercase hostnames', () => {
    expect(isRestrictedUrl('https://Docs.GitHub.com/en/get-started')).toBe(false);
    expect(isRestrictedUrl('http://localhost:3000/dashboard')).toBe(false);

    expect(extractBasicHostname('https://Docs.GitHub.com/en/get-started')).toBe('docs.github.com');
    expect(extractBasicHostname('http://localhost:3000/dashboard')).toBe('localhost');
    expect(extractBasicHostname('chrome://settings')).toBe('');
    expect(extractBasicHostname(undefined)).toBe('');
  });
});
