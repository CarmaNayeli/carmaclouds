#!/usr/bin/env node

/**
 * Keeps the version number the same in every file that ships.
 *
 * packages/carmaclouds/manifest_firefox.json holds the real version; every other file follows it.
 * @carmaclouds/core isn't in the list: it is published to npm with a version of its own.
 *
 *   node scripts/sync-versions.js            copy the current version everywhere
 *   node scripts/sync-versions.js patch      raise it first (patch, minor, major or x.y.z)
 *   node scripts/sync-versions.js --check    change nothing, fail if a file differs
 */

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const SOURCE = 'packages/carmaclouds/manifest_firefox.json';
const JSON_VERSION = /("version"\s*:\s*")(\d+\.\d+\.\d+)(")/;
const README_VERSION = /(\*\*Version:\*\*\s*)(\d+\.\d+\.\d+)()/;

const targets = [
  [SOURCE, JSON_VERSION],
  ['packages/carmaclouds/manifest.json', JSON_VERSION],
  ['packages/carmaclouds/package.json', JSON_VERSION],
  ['packages/carmaclouds/owlbear-extension/manifest.json', JSON_VERSION],
  ['packages/carmaclouds/foundry-module/module.json', JSON_VERSION],
  ['packages/carmaclouds/foundry-module/README.md', README_VERSION],
  ['package.json', JSON_VERSION],
  ['website/package.json', JSON_VERSION],
];

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

function versionOf(file, pattern) {
  const match = read(file).match(pattern);
  if (!match) throw new Error(`No version found in ${file}`);
  return match[2];
}

function nextVersion(current, change) {
  if (/^\d+\.\d+\.\d+$/.test(change)) return change;
  const [major, minor, patch] = current.split('.').map(Number);
  if (change === 'major') return `${major + 1}.0.0`;
  if (change === 'minor') return `${major}.${minor + 1}.0`;
  if (change === 'patch') return `${major}.${minor}.${patch + 1}`;
  throw new Error(`Unknown version change "${change}": use patch, minor, major or x.y.z`);
}

const arg = process.argv[2];
const current = versionOf(SOURCE, JSON_VERSION);

if (arg === '--check') {
  const wrong = targets.filter(([file, pattern]) => versionOf(file, pattern) !== current);
  wrong.forEach(([file, pattern]) => console.error(`${file} says ${versionOf(file, pattern)}, expected ${current}`));
  if (wrong.length) process.exit(1);
  console.log(`Every file says ${current}`);
} else {
  const version = arg ? nextVersion(current, arg) : current;
  for (const [file, pattern] of targets) {
    const before = versionOf(file, pattern);
    if (before === version) continue;
    fs.writeFileSync(path.join(root, file), read(file).replace(pattern, `$1${version}$3`));
    console.log(`${file}: ${before} -> ${version}`);
  }
  console.log(`Version ${version}`);
}
