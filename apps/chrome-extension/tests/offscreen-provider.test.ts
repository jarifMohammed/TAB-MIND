import type { CoreLogger } from '@tabmind/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OffscreenEmbeddingProvider } from '../src/intelligence/offscreen-embedding-provider.js';

describe('OffscreenEmbeddingProvider', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates offscreen document when absent and returns embedding vectors', async () => {
    const createDocument = vi.fn().mockResolvedValue(undefined);
    const getContexts = vi.fn().mockResolvedValue([]);
    const sendMessage = vi.fn().mockResolvedValue({
      ok: true,
      vectors: [[0.1, 0.2, 0.3]],
    });

    vi.stubGlobal('chrome', {
      runtime: {
        getURL: vi.fn((p: string) => `chrome-extension://id/${p}`),
        getContexts,
        sendMessage,
        ContextType: { OFFSCREEN_DOCUMENT: 'OFFSCREEN_DOCUMENT' },
      },
      offscreen: {
        createDocument,
        Reason: { WORKERS: 'WORKERS' },
      },
    });

    const logger: CoreLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const provider = new OffscreenEmbeddingProvider(logger);

    const vector = await provider.embed('Apply for Software Engineer');
    expect(createDocument).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith({
      target: 'offscreen',
      type: 'EMBED_TEXTS',
      texts: ['Apply for Software Engineer'],
    });
    expect(vector).toEqual([0.1, 0.2, 0.3]);
  });

  it('logs warning and returns empty vector when offscreen inference fails', async () => {
    const warn = vi.fn();
    vi.stubGlobal('chrome', {
      runtime: {
        getURL: vi.fn((p: string) => `chrome-extension://id/${p}`),
        getContexts: vi
          .fn()
          .mockResolvedValue([{ documentUrl: 'chrome-extension://id/offscreen.html' }]),
        sendMessage: vi.fn().mockResolvedValue({ ok: false, error: 'Offline' }),
        ContextType: { OFFSCREEN_DOCUMENT: 'OFFSCREEN_DOCUMENT' },
      },
      offscreen: {
        createDocument: vi.fn(),
        Reason: { WORKERS: 'WORKERS' },
      },
    });

    const provider = new OffscreenEmbeddingProvider({ info: vi.fn(), warn, error: vi.fn() });
    const vector = await provider.embed('test');
    expect(vector).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
