// Foundry and Owlbear load these files as they are, without a build step that would catch a typo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { transformSync } from 'esbuild';

const root = path.join(import.meta.dirname, '..');

for (const dir of ['foundry-module/scripts', 'owlbear-extension']) {
  test(`every script in ${dir} can be read`, () => {
    const files = fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith('.js'));
    assert.ok(files.length > 0);
    for (const file of files) {
      const code = fs.readFileSync(path.join(root, dir, file), 'utf8');
      assert.doesNotThrow(() => transformSync(code, { loader: 'js', logLevel: 'silent' }), `${dir}/${file}`);
    }
  });
}
