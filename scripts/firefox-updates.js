#!/usr/bin/env node

/**
 * Writes website/public/firefox-updates.json, which installed copies of the Firefox add-on check
 * for new versions. Run it after a newly signed .xpi is in website/public (sign-firefox.ps1 does).
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.join(__dirname, '..');
const publicDir = path.join(root, 'website', 'public');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'packages/carmaclouds/dist/manifest.json'), 'utf8'));
const { id, strict_min_version } = manifest.browser_specific_settings.gecko;
const xpi = fs.readFileSync(path.join(publicDir, 'carmaclouds-firefox.xpi'));

const updates = {
  addons: {
    [id]: {
      updates: [{
        version: manifest.version,
        update_link: 'https://carmaclouds.vercel.app/carmaclouds-firefox.xpi',
        update_hash: `sha256:${crypto.createHash('sha256').update(xpi).digest('hex')}`,
        applications: { gecko: { strict_min_version } },
      }],
    },
  },
};

fs.writeFileSync(path.join(publicDir, 'firefox-updates.json'), JSON.stringify(updates, null, 2) + '\n');
console.log(`firefox-updates.json now offers ${manifest.version}`);
