import fs from 'node:fs';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

function inlineBrandAssetsPlugin(): Plugin {
  const assetSpecs: Array<{ publicUrl: string; relPath: string; mime: string }> = [
    {
      publicUrl: '/assets/aistudio/2022-09-10_12-11-12_b7b4b146.jpg',
      relPath: 'public/assets/aistudio/2022-09-10_12-11-12_b7b4b146.jpg',
      mime: 'image/jpeg',
    },
    {
      publicUrl: '/pwa-192x192.png',
      relPath: 'public/pwa-192x192.png',
      mime: 'image/png',
    },
    {
      publicUrl: '/apple-touch-icon.png',
      relPath: 'public/apple-touch-icon.png',
      mime: 'image/png',
    },
    {
      publicUrl: '/icon.svg',
      relPath: 'public/icon.svg',
      mime: 'image/svg+xml',
    },
  ];

  const getReplacements = (): Array<{ publicUrl: string; dataUri: string }> => {
    const out: Array<{ publicUrl: string; dataUri: string }> = [];
    for (const spec of assetSpecs) {
      const abs = path.resolve(import.meta.dirname, spec.relPath);
      if (fs.existsSync(abs)) {
        const b64 = fs.readFileSync(abs).toString('base64');
        out.push({
          publicUrl: spec.publicUrl,
          dataUri: `data:${spec.mime};base64,${b64}`,
        });
      }
    }
    return out;
  };

  const replaceAllAssets = (
    input: string,
    replacements: Array<{ publicUrl: string; dataUri: string }>
  ): string => {
    let out = input;
    for (const r of replacements) {
      const dotPrefixed = `.${r.publicUrl}`;
      if (out.includes(dotPrefixed)) {
        out = out.replaceAll(dotPrefixed, r.dataUri);
      }
      if (out.includes(r.publicUrl)) {
        out = out.replaceAll(r.publicUrl, r.dataUri);
      }
    }
    return out;
  };

  return {
    name: 'inline-ssk-brand-assets-for-gas',
    apply: 'build',
    generateBundle(_options, bundle) {
      const replacements = getReplacements();
      if (replacements.length === 0) return;

      for (const chunk of Object.values(bundle)) {
        if (chunk.type === 'asset' && typeof chunk.source === 'string') {
          chunk.source = replaceAllAssets(chunk.source, replacements);
        } else if (chunk.type === 'chunk') {
          chunk.code = replaceAllAssets(chunk.code, replacements);
        }
      }
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const replacements = getReplacements();
        if (replacements.length === 0) return html;
        return replaceAllAssets(html, replacements);
      },
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), inlineBrandAssetsPlugin(), viteSingleFile()],
  resolve: {
    alias: [
      {
        find: /.*\/services\/googleAuth(?:\.ts)?$/,
        replacement: path.resolve(import.meta.dirname, 'src/services/googleAuth.gas.ts'),
      },
    ],
  },
  build: {
    outDir: 'dist-gas',
    emptyOutDir: true,
    copyPublicDir: false,
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
  },
});
