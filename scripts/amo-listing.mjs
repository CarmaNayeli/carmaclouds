#!/usr/bin/env node
/**
 * Fills in the parts of the addons.mozilla.org listing that web-ext doesn't send: the privacy policy,
 * the icon and the screenshots. The name, summary, description, category, homepage and license come
 * from packages/carmaclouds/amo-metadata.json with each signed version.
 *
 *   node scripts/amo-listing.mjs            privacy policy and icon; screenshots only if there are none
 *   node scripts/amo-listing.mjs --shots    also replace the screenshots with docs/store/1-5
 *
 * Reads WEB_EXT_API_KEY and WEB_EXT_API_SECRET from the environment or from .env at the repo root.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const API = 'https://addons.mozilla.org/api/v5/addons/addon/carmaclouds@carmabella.com/';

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
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function token() {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: keys.WEB_EXT_API_KEY, jti: crypto.randomUUID(), iat: now, exp: now + 60 })}`;
  return `JWT ${body}.${crypto.createHmac('sha256', keys.WEB_EXT_API_SECRET).update(body).digest('base64url')}`;
}
async function call(method, url, body) {
  const json = body && !(body instanceof FormData);
  const res = await fetch(url, {
    method,
    headers: { Authorization: token(), ...(json ? { 'Content-Type': 'application/json' } : {}) },
    body: json ? JSON.stringify(body) : body,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${url}: HTTP ${res.status} ${JSON.stringify(data)}`);
  return data;
}
const image = (file) => new Blob([fs.readFileSync(file)], { type: 'image/png' });

// Privacy policy: the short version, pointing at the full one on the website.
const privacy = `CarmaClouds only sends data when you choose to sync a character. The full, current policy is at https://carmaclouds.com/privacy.

What it stores, in our database (Supabase, in the European Union):
- The D&D characters you sync, and their play state (hit points, spell slots, resources and the like), so your other devices and tabletops can carry on.
- Your DiceCloud username, user ID and login token, so it can fetch your characters. The token is encrypted and only your own account can read it.
- An account identifier: an anonymous account by default, or an email address and password if you make the optional account for Owlbear Rodeo and Foundry VTT.
- Token pictures you add to an Owlbear Rodeo scene, at a public web address so everyone in the room can see them.

It does not collect browsing history, shows no ads and does no tracking. Your data is never sold. You can delete single characters, or everything stored for you, from inside the extension.

Contact: open an issue at https://github.com/CarmaNayeli/carmaclouds/issues.`;
await call('PATCH', `${API}eula_policy/`, { privacy_policy: { 'en-US': privacy } });
console.log('Privacy policy set.');

const icon = new FormData();
icon.set('icon', image(path.join(root, 'packages/carmaclouds/icons/icon128.png')), 'icon128.png');
await call('PATCH', API, icon);
console.log('Icon set.');

const addon = await call('GET', `${API}?lang=en-US`);
const shots = ['1-sheet', '2-spells', '3-prepare', '4-sync', '5-house-rules'];
if (addon.previews.length && !process.argv.includes('--shots')) {
  console.log(`Screenshots: ${addon.previews.length} already there, left as they are.`);
} else {
  for (const p of addon.previews) await call('DELETE', `${API}previews/${p.id}/`);
  for (const [i, name] of shots.entries()) {
    const form = new FormData();
    form.set('image', image(path.join(root, 'docs/store', `${name}.png`)), `${name}.png`);
    form.set('position', String(i));
    await call('POST', `${API}previews/`, form);
  }
  console.log(`Screenshots: ${shots.length} uploaded.`);
}
