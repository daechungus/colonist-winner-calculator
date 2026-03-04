import * as esbuild from 'esbuild';
import { copyFileSync, mkdirSync } from 'fs';

const watch = process.argv.includes('--watch');

mkdirSync('dist', { recursive: true });
copyFileSync('src/ui/panel.css', 'dist/panel.css');

const USERSCRIPT_BANNER = `\
// ==UserScript==
// @name         Colonist Win Probability
// @namespace    colonist-win-probability
// @version      0.1.0
// @description  Real-time win probability panel for Colonist.io
// @match        https://colonist.io/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==
`;

const shared = {
  bundle: true,
  target: ['chrome120'],
  logLevel: 'info',
};

const entries = [
  { entryPoints: ['src/content/index.ts'],          outfile: 'dist/content.js',   format: 'iife' },
  { entryPoints: ['src/injected/diagnostic.ts'],    outfile: 'dist/injected.js',  format: 'iife' },
  { entryPoints: ['src/worker/index.ts'],           outfile: 'dist/worker.js',    format: 'esm'  },
  {
    entryPoints: ['src/userscript/index.ts'],
    outfile: 'dist/colonist-win-prob.user.js',
    format: 'iife',
    banner: { js: USERSCRIPT_BANNER },
    loader: { '.css': 'text' },   // inline CSS as a string so injectStyles() can use it
  },
];

if (watch) {
  const ctxs = await Promise.all(entries.map(e => esbuild.context({ ...shared, ...e })));
  await Promise.all(ctxs.map(c => c.watch()));
  console.log('[CWP] Watching for changes...');
} else {
  await Promise.all(entries.map(e => esbuild.build({ ...shared, ...e })));
  console.log('[CWP] Build complete.');
}
