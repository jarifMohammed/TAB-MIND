import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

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
      for (const fileName of readdirSync(sourceDir)) {
        if (
          fileName.startsWith('ort-wasm') &&
          (fileName.endsWith('.wasm') || fileName.endsWith('.mjs'))
        ) {
          copyFileSync(resolve(sourceDir, fileName), resolve(targetDir, fileName));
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
