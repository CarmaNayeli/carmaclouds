#!/usr/bin/env node
/**
 * Sends a new version of the extension to the Chrome Web Store: uploads website/public/carmaclouds-chrome.zip
 * and submits it for review, when its version is higher than both the published one and any version waiting
 * for review. Otherwise it only says why it did nothing. .github/workflows/chrome-store.yml runs it after the
 * tests pass on master, and once a day so a version held back by an earlier review goes up afterwards.
 *
 *   node scripts/chrome-store.mjs [--dry-run] [--key path/to/key.json]
 *
 * The key is the store's service account (docs/STORE-LISTING.md): CWS_SERVICE_ACCOUNT_KEY holds its JSON,
 * or --key names the file. --dry-run only reads the store's status.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PUBLISHER = 'ecce7f80-8d62-4554-8263-1e5f7cca6aeb';
const ITEM = 'epjigoeafgchjihjemlkgckhomablfgb';
const API = `https://chromewebstore.googleapis.com/v2/publishers/${PUBLISHER}/items/${ITEM}`;
const UPLOAD = `https://chromewebstore.googleapis.com/upload/v2/publishers/${PUBLISHER}/items/${ITEM}:upload`;

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const zip = path.join(root, 'website', 'public', 'carmaclouds-chrome.zip');
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const keyFile = args.includes('--key') ? args[args.indexOf('--key') + 1] : null;
const keyJson = keyFile ? fs.readFileSync(keyFile, 'utf8') : process.env.CWS_SERVICE_ACCOUNT_KEY;
if (!keyJson) {
  console.error('No key: set CWS_SERVICE_ACCOUNT_KEY or pass --key.');
  process.exit(1);
}
const key = JSON.parse(keyJson);

// The version the zip says, which must be the repository's.
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const zipVersion = JSON.parse(execFileSync('unzip', ['-p', zip, 'manifest.json'], { encoding: 'utf8' })).version;
if (zipVersion !== version) {
  console.error(`The zip is ${zipVersion} but package.json says ${version}; build first.`);
  process.exit(1);
}

const newer = (a, b) => {
  if (!b) return true;
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};
const versionOf = (revision) => revision?.distributionChannels?.map((c) => c.crxVersion).filter(Boolean).sort((a, b) => (newer(a, b) ? -1 : 1))[0];

// A short-lived access token for the service account.
async function accessToken() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/chromewebstore', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 600 })}`;
  const assertion = `${body}.${crypto.sign('RSA-SHA256', Buffer.from(body), key.private_key).toString('base64url')}`;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Sign-in failed: ${data.error} ${data.error_description ?? ''}`);
  return data.access_token;
}
const token = await accessToken();
async function call(method, url, body, type) {
  const res = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, ...(type ? { 'Content-Type': type } : {}) }, body });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${url.replace(/^https:\/\/[^/]+/, '')}: HTTP ${res.status} ${JSON.stringify(data.error ?? data)}`);
  return data;
}

const status = await call('GET', `${API}:fetchStatus`);
const published = versionOf(status.publishedItemRevisionStatus);
const submitted = versionOf(status.submittedItemRevisionStatus);
const waiting = status.submittedItemRevisionStatus?.state;
console.log(`Repository: ${version}. Published: ${published ?? 'none'}. Waiting for review: ${submitted ? `${submitted} (${waiting})` : 'none'}.`);

if (!newer(version, published) || (submitted && !newer(version, submitted))) {
  console.log('Nothing to send: the store already has this version.');
  process.exit(0);
}
if (submitted) {
  console.log(`Not sending ${version} yet: ${submitted} is still in review. The daily run tries again.`);
  process.exit(0);
}
if (dryRun) {
  console.log(`Would upload and submit ${version} (dry run).`);
  process.exit(0);
}

let upload = await call('POST', UPLOAD, fs.readFileSync(zip), 'application/zip');
for (let i = 0; upload.uploadState === 'IN_PROGRESS' && i < 30; i++) {
  await new Promise((r) => setTimeout(r, 10_000));
  const s = await call('GET', `${API}:fetchStatus`);
  upload = { ...upload, uploadState: s.lastAsyncUploadState ?? upload.uploadState };
}
if (upload.uploadState !== 'SUCCEEDED') throw new Error(`Upload did not finish: ${JSON.stringify(upload)}`);
console.log(`Uploaded ${upload.crxVersion ?? version}.`);

const result = await call('POST', `${API}:publish`, '{}', 'application/json');
console.log(`Submitted ${version} for review: ${result.state ?? JSON.stringify(result)}.`);
