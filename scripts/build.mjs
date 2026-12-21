import { rm } from 'node:fs/promises';
import { build as esbuild } from 'esbuild';
import { build as viteBuild } from 'vite';

const workerOnly = process.argv.includes('--worker');
const clientOnly = process.argv.includes('--client');

if (!workerOnly) {
  await rm('dist/client', { recursive: true, force: true });
  await viteBuild({ configFile: 'vite.config.mjs' });
}

if (!clientOnly) {
  await esbuild({
    entryPoints: ['src/worker/index.ts'],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    outfile: 'dist/worker.js',
    minify: true,
    legalComments: 'none',
    logLevel: 'info',
  });
}
