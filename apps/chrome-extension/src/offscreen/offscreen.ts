import { env, pipeline, type FeatureExtractionPipeline } from '@huggingface/transformers';
import { createLogger } from '../shared/logger.js';

const MODEL_ID = 'Xenova/all-MiniLM-L6-v2';
const logger = createLogger('OffscreenAI');

interface EmbedMessage {
  target: 'offscreen';
  type: 'EMBED_TEXTS';
  texts: string[];
}

interface EmbedResponse {
  ok: boolean;
  vectors?: number[][];
  error?: string;
}

function configureTransformersEnv(): void {
  env.allowLocalModels = false;
  env.useBrowserCache = true;

  const wasmConfig = env.backends.onnx.wasm;
  if (wasmConfig) {
    wasmConfig.wasmPaths = chrome.runtime.getURL('ort/');
    // Single-threaded WASM avoids SharedArrayBuffer/COOP header requirements in extension pages.
    wasmConfig.numThreads = 1;
  }
}

let extractorPromise: Promise<FeatureExtractionPipeline> | null = null;

async function hasWebGpuAdapter(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('gpu' in navigator)) {
    return false;
  }
  try {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
    const adapter = await gpu?.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

async function getExtractor(): Promise<FeatureExtractionPipeline> {
  if (!extractorPromise) {
    extractorPromise = (async () => {
      configureTransformersEnv();
      const useWebGpu = await hasWebGpuAdapter();
      const device = useWebGpu ? 'webgpu' : 'wasm';
      logger.info(`loading_model id=${MODEL_ID} device=${device}`);

      try {
        return await pipeline('feature-extraction', MODEL_ID, {
          dtype: 'q8',
          device,
        });
      } catch (err) {
        if (device === 'webgpu') {
          logger.warn('webgpu_init_failed falling_back_to_wasm');
          return await pipeline('feature-extraction', MODEL_ID, {
            dtype: 'q8',
            device: 'wasm',
          });
        }
        throw err;
      }
    })().catch((err: unknown) => {
      extractorPromise = null;
      throw err;
    });
  }

  return extractorPromise;
}

async function embedTexts(texts: readonly string[]): Promise<number[][]> {
  if (texts.length === 0) {
    return [];
  }

  const extractor = await getExtractor();
  const vectors: number[][] = [];

  for (const text of texts) {
    const output = await extractor(text, { pooling: 'mean', normalize: true });
    vectors.push(Array.from(output.data as Float32Array));
  }

  return vectors;
}

function isEmbedMessage(msg: unknown): msg is EmbedMessage {
  return (
    typeof msg === 'object' &&
    msg !== null &&
    'target' in msg &&
    msg.target === 'offscreen' &&
    'type' in msg &&
    msg.type === 'EMBED_TEXTS' &&
    'texts' in msg &&
    Array.isArray(msg.texts)
  );
}

chrome.runtime.onMessage.addListener(
  (message: unknown, _sender, sendResponse: (res: EmbedResponse) => void): boolean => {
    if (!isEmbedMessage(message)) {
      return false;
    }

    void embedTexts(message.texts)
      .then((vectors) => {
        sendResponse({ ok: true, vectors });
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : 'Local embedding inference failed';
        logger.error(`inference_failed error=${msg}`);
        sendResponse({ ok: false, error: msg });
      });

    return true;
  },
);
