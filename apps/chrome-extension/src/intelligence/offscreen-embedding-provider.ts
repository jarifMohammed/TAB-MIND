import type { CoreLogger, EmbeddingProvider } from '@tabmind/core';

const OFFSCREEN_DOCUMENT_PATH = 'offscreen.html';

interface OffscreenEmbedResponse {
  ok: boolean;
  vectors?: number[][];
  error?: string;
}

/**
 * EmbeddingProvider adapter that runs Transformers.js inference inside a Chrome MV3
 * Offscreen Document so neither the service worker nor popup UI thread is blocked.
 */
export class OffscreenEmbeddingProvider implements EmbeddingProvider {
  private creatingDocument: Promise<void> | null = null;

  constructor(private readonly logger: CoreLogger) {}

  async embed(text: string): Promise<number[]> {
    const vectors = await this.embedBatch([text]);
    return vectors[0] ?? [];
  }

  async embedBatch(texts: readonly string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    await this.ensureOffscreenDocument();

    const response: unknown = await chrome.runtime.sendMessage({
      target: 'offscreen',
      type: 'EMBED_TEXTS',
      texts: [...texts],
    });

    if (
      typeof response === 'object' &&
      response !== null &&
      'ok' in response &&
      response.ok === true &&
      'vectors' in response &&
      Array.isArray(response.vectors)
    ) {
      return (response as OffscreenEmbedResponse).vectors ?? [];
    }

    const errMsg =
      typeof response === 'object' &&
      response !== null &&
      'error' in response &&
      typeof response.error === 'string'
        ? response.error
        : 'Offscreen embedding response invalid';

    this.logger.warn(`semantic_embed_unavailable reason=${errMsg}`);
    return [];
  }

  private async ensureOffscreenDocument(): Promise<void> {
    const offscreenUrl = chrome.runtime.getURL(OFFSCREEN_DOCUMENT_PATH);

    const hasExisting = await this.hasOffscreenDocument(offscreenUrl);
    if (hasExisting) {
      return;
    }

    if (this.creatingDocument) {
      await this.creatingDocument;
      return;
    }

    this.creatingDocument = chrome.offscreen
      .createDocument({
        url: OFFSCREEN_DOCUMENT_PATH,
        reasons: [chrome.offscreen.Reason.WORKERS],
        justification:
          'Run local semantic tab embeddings (Transformers.js) outside the UI and service worker.',
      })
      .finally(() => {
        this.creatingDocument = null;
      });

    await this.creatingDocument;
  }

  private async hasOffscreenDocument(offscreenUrl: string): Promise<boolean> {
    if (typeof chrome.runtime.getContexts === 'function') {
      const contexts = await chrome.runtime.getContexts({
        contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
        documentUrls: [offscreenUrl],
      });
      return contexts.length > 0;
    }
    return false;
  }
}
