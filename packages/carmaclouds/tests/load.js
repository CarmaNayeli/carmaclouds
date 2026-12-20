/**
 * Loads a module of the extension with esbuild, so that what it takes from
 * @carmaclouds/core comes from core's TypeScript: no build needed first.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildSync } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));

/** `modules`: paths from packages/carmaclouds. Returns everything they export, sharing one copy of each. */
export async function load(...modules) {
  const dir = mkdtempSync(path.join(tmpdir(), 'cc-test-'));
  const outfile = path.join(dir, 'bundle.mjs');
  buildSync({
    stdin: { contents: modules.map((m) => `export * from './${m}';`).join('\n'), resolveDir: path.join(here, '..') },
    bundle: true, format: 'esm', platform: 'node', outfile, logLevel: 'warning',
    external: ['*/cc-core.js'], // the Foundry module's own bundle; tests give its scripts the source instead
    alias: {
      '@carmaclouds/core/ir': path.join(here, '../../core/src/ir/index.ts'),
      '@carmaclouds/core/render': path.join(here, '../../core/src/render/index.ts'),
    },
  });
  try {
    return await import(pathToFileURL(outfile).href);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
