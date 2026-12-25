#!/usr/bin/env node
/**
 * Runs Mozilla's checks (web-ext lint) on dist/, as for an add-on listed on addons.mozilla.org, and hides
 * the warnings that have already been checked.
 *
 * Mozilla's checker warns about every place that puts HTML into a page (innerHTML and the like), safe or
 * not, and can't be told to skip one. Each of those places was checked by hand: the values in it are
 * numbers, fixed text from the code, or escaped. They are listed in firefox-lint-checked.json by file and
 * line of code, so a new one, or a changed one, is still shown.
 *
 *   npm run lint:firefox             fails on an error or on an HTML insertion that isn't on the list
 *   npm run lint:firefox -- --update writes the current HTML insertions to the list (check them first)
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist = path.join(root, 'dist');
const listFile = path.join(root, 'scripts', 'firefox-lint-checked.json');
const update = process.argv.includes('--update');

// Older Firefox versions ignore the data statement; that is expected, so these two are not shown either.
const EXPECTED = new Set(['KEY_FIREFOX_UNSUPPORTED_BY_MIN_VERSION', 'KEY_FIREFOX_ANDROID_UNSUPPORTED_BY_MIN_VERSION']);
const expected = (w) => EXPECTED.has(w.code) && /data_collection_permissions/.test(w.description || '');

const run = spawnSync('npx', ['web-ext', 'lint', '--source-dir=dist', '--output=json'], {
  cwd: root, shell: process.platform === 'win32', encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
});
const start = run.stdout.indexOf('{');
if (start < 0) {
  process.stderr.write(run.stdout + run.stderr);
  process.exit(1);
}
const report = JSON.parse(run.stdout.slice(start));

// One key per HTML insertion: the file and its line of code, without spacing, so moving code doesn't matter.
const lines = new Map();
const keyOf = (w) => {
  if (!lines.has(w.file)) lines.set(w.file, readFileSync(path.join(dist, w.file), 'utf8').split('\n'));
  return `${w.file} | ${(lines.get(w.file)[w.line - 1] || '').trim().replace(/\s+/g, ' ')}`;
};
const html = report.warnings.filter((w) => w.code === 'UNSAFE_VAR_ASSIGNMENT');
const keys = html.map(keyOf).sort();

if (update) {
  writeFileSync(listFile, JSON.stringify(keys, null, 2) + '\n');
  console.log(`Listed ${keys.length} HTML insertions in ${path.relative(root, listFile)}.`);
  process.exit(0);
}

// Each listed line may appear as often as it is listed; more copies than that count as new.
const left = new Map();
for (const k of existsSync(listFile) ? JSON.parse(readFileSync(listFile, 'utf8')) : []) left.set(k, (left.get(k) || 0) + 1);
const fresh = html.filter((w) => {
  const k = keyOf(w);
  if (!left.get(k)) return true;
  left.set(k, left.get(k) - 1);
  return false;
});
const others = [...report.notices, ...report.warnings.filter((w) => w.code !== 'UNSAFE_VAR_ASSIGNMENT' && !expected(w))];
const show = (kind, w) => console.log(`${kind} ${w.code}${w.file ? ` ${w.file}:${w.line ?? ''}` : ''}\n  ${w.message}${w.description ? `\n  ${w.description}` : ''}`);

report.errors.forEach((w) => show('ERROR', w));
others.forEach((w) => show('WARNING', w));
fresh.forEach((w) => show('NEW HTML', w));

console.log(`\nMozilla's checks: ${report.errors.length} errors, ${others.length} warnings, ${fresh.length} new HTML insertions` +
  ` (${html.length - fresh.length} checked ones hidden).`);
if (fresh.length) {
  console.log('Make sure every value in a new HTML insertion is escaped, then run: npm run lint:firefox -- --update');
}
process.exit(report.errors.length || fresh.length ? 1 : 0);
