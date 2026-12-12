import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const ORT_WASM_FILES = [
  'ort-wasm-simd-threaded.jsep.wasm',
  'ort-wasm-simd-threaded.jsep.mjs',
  'ort-wasm-simd-threaded.wasm',
  'ort-wasm-simd-threaded.mjs',
];

function copyOnnxWasmAssets(): Plugin {
  return {
    name: 'copy-onnx-wasm-assets',
    writeBundle() {
      const workspaceOrtDir = resolve(
        import.meta.dirname,
        '../../node_modules/onnxruntime-web/dist',
      );
      const localOrtDir = resolve(import.meta.dirname, 'node_modules/onnxruntime-web/dist');
      const sourceDir = existsSync(workspaceOrtDir) ? workspaceOrtDir : localOrtDir;
      const targetDir = resolve(import.meta.dirname, 'dist/ort');

      if (!existsSync(sourceDir)) {
        return;
      }

      mkdirSync(targetDir, { recursive: true });
      for (const fileName of ORT_WASM_FILES) {
        const src = resolve(sourceDir, fileName);
        if (existsSync(src)) {
          copyFileSync(src, resolve(targetDir, fileName));
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), copyOnnxWasmAssets()],
  publicDir: 'public',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    rollupOptions: {
      input: {
        popup: resolve(import.meta.dirname, 'popup.html'),
        offscreen: resolve(import.meta.dirname, 'offscreen.html'),
        'service-worker': resolve(import.meta.dirname, 'src/background/service-worker.ts'),
      },
      output: {
        entryFileNames: (chunkInfo) => {
          if (chunkInfo.name === 'service-worker') {
            return 'background/service-worker.js';
          }
          return 'assets/[name]-[hash].js';
        },
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash].[ext]',
      },
    },
  },
});
