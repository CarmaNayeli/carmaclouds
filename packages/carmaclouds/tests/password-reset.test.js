// Every place that asks for the CarmaClouds password offers a way to reset it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
// The popup's other password field is for DiceCloud, which has its own reset.
const DICECLOUD = /<input[^>]*id="password"[^>]*>/g;

test('each CarmaClouds sign-in form links to the password reset page', () => {
  let forms = 0;
  for (const dir of ['src', 'foundry-module/scripts', 'owlbear-extension']) {
    for (const file of fs.readdirSync(path.join(root, dir), { recursive: true })) {
      if (!/\.(js|html)$/.test(file) || file.includes('vendor')) continue;
      const text = fs.readFileSync(path.join(root, dir, file), 'utf8').replace(DICECLOUD, '');
      const fields = text.match(/type="password"/g)?.length ?? 0;
      const links = text.match(/href="https:\/\/carmaclouds\.com\/reset-password"/g)?.length ?? 0;
      assert.equal(links, fields, `${dir}/${file}`);
      forms += fields;
    }
  }
  assert.equal(forms, 4, 'the extension, Owlbear and two in Foundry');
});
