/**
 * Make the 440x280 small promo tile for the Chrome Web Store (docs/store/promo-tile.png).
 * Run `node tests/browser/store-tile.mjs`; no build needed.
 */
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { PACKAGE_DIR, closeBrowser, launchOptions } from './browser.js';

const OUT = path.join(PACKAGE_DIR, '..', '..', 'docs', 'store', 'promo-tile.png');
const logo = fs.readFileSync(path.join(PACKAGE_DIR, 'icons', 'icon.svg')).toString('base64');
const browser = await puppeteer.launch(launchOptions());
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 440, height: 280, deviceScaleFactor: 1 });
  await page.setContent(`<body style="margin:0;width:440px;height:280px;background:linear-gradient(135deg,#0f2a1c,#17121f 70%);color:#fff;font-family:Segoe UI,Arial,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px">
    <div style="display:flex;align-items:center;gap:14px">
      <img src="data:image/svg+xml;base64,${logo}" style="width:72px;height:72px">
      <span style="font-size:40px;font-weight:700">CarmaClouds</span>
    </div>
    <div style="font-size:19px;color:#cfd8d3;text-align:center;line-height:1.35">Your DiceCloud characters on<br>Roll20, Owlbear Rodeo and Foundry</div>
  </body>`);
  await page.screenshot({ path: OUT });
  console.log(`Saved ${OUT}`);
} finally {
  await closeBrowser(browser);
}
