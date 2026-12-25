#!/usr/bin/env node
/**
 * Fetches the signed .xpi of this version from addons.mozilla.org once Mozilla has approved it, and
 * puts it on the website: website/public/carmaclouds-firefox.xpi and firefox-updates.json.
 *
 * sign-firefox.ps1 runs this itself. Run it by hand when signing stopped waiting before the review
 * was done:   node scripts/firefox-fetch-signed.mjs [version]  (default: the version in package.json)
 *
 * Reads WEB_EXT_API_KEY and WEB_EXT_API_SECRET from the environment or from .env at the repo root.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ID = 'carmaclouds@carmabella.com';
const version = process.argv[2] || JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;

const keys = { WEB_EXT_API_KEY: process.env.WEB_EXT_API_KEY, WEB_EXT_API_SECRET: process.env.WEB_EXT_API_SECRET };
const envFile = path.join(root, '.env');
if ((!keys.WEB_EXT_API_KEY || !keys.WEB_EXT_API_SECRET) && fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*(WEB_EXT_API_KEY|WEB_EXT_API_SECRET)\s*=\s*"?(.*?)"?\s*$/);
    if (m && !keys[m[1]]) keys[m[1]] = m[2];
  }
}
if (!keys.WEB_EXT_API_KEY || !keys.WEB_EXT_API_SECRET) {
  console.error('Missing WEB_EXT_API_KEY or WEB_EXT_API_SECRET (environment or .env).');
  process.exit(1);
}

// Mozilla's API takes a short-lived token signed with the key's secret.
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function token() {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: keys.WEB_EXT_API_KEY, jti: crypto.randomUUID(), iat: now, exp: now + 60 })}`;
  return `JWT ${body}.${crypto.createHmac('sha256', keys.WEB_EXT_API_SECRET).update(body).digest('base64url')}`;
}

const res = await fetch(`https://addons.mozilla.org/api/v5/addons/addon/${ID}/versions/v${version}/`, { headers: { Authorization: token() } });
if (!res.ok) {
  console.error(`Mozilla has no version ${version} of the add-on (HTTP ${res.status}).`);
  process.exit(1);
}
const info = await res.json();
const status = info.file?.status;
if (status !== 'public' || !info.file?.url) {
  console.log(`Version ${version} (${info.channel}) is not approved yet (file status: ${status ?? 'none'}). Run this again later.`);
  process.exit(2);
}

const file = await fetch(info.file.url, { headers: { Authorization: token() } });
if (!file.ok) {
  console.error(`Could not download the signed file (HTTP ${file.status}).`);
  process.exit(1);
}
const xpi = Buffer.from(await file.arrayBuffer());
const releases = path.join(root, 'releases');
fs.mkdirSync(releases, { recursive: true });
fs.writeFileSync(path.join(releases, `carmaclouds-${version}.xpi`), xpi);
fs.writeFileSync(path.join(root, 'website', 'public', 'carmaclouds-firefox.xpi'), xpi);
console.log(`Signed ${version} (${info.channel}) saved to releases/ and website/public/carmaclouds-firefox.xpi`);

// Copies installed from the website before 2.8.49 still look here for updates.
execFileSync(process.execPath, [path.join(root, 'scripts', 'firefox-updates.js')], { stdio: 'inherit' });
