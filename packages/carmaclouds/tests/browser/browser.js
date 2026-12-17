/**
 * Shared set-up for the browser tests: finds a Chromium browser and builds a
 * copy of the extension that talks to a fake Supabase server.
 *
 * The browser comes from CHROME_PATH, or else a usual Chrome/Edge install.
 * When none is found the tests are skipped, so `npm run test:browser` needs a
 * build (`npm run build`) and a browser, nothing else.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PACKAGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DIST_CHROME = path.join(PACKAGE_DIR, 'dist-chrome');
export const SUPABASE_URL = 'https://luiesmfjdcmpywavvfqm.supabase.co';

const CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];

export function findBrowser() {
  return CANDIDATES.find((p) => p && fs.existsSync(p)) || null;
}

/** Why the browser tests can't run here, or null when they can. */
export function skipReason() {
  // On CI a missing browser or build is a failure, not a skip.
  if (process.env.CI) return null;
  if (!findBrowser()) return 'no Chrome or Edge found (set CHROME_PATH)';
  if (!fs.existsSync(path.join(DIST_CHROME, 'manifest.json'))) return 'no build (run npm run build first)';
  return null;
}

/** Options for puppeteer.launch. CI runners need the sandbox turned off. */
export function launchOptions(extra = {}) {
  return {
    executablePath: findBrowser(),
    headless: true,
    args: ['--no-first-run', ...(process.env.CI ? ['--no-sandbox'] : [])],
    ...extra,
  };
}

/** A temporary folder. Remove it with removeDir once the browser is closed. */
export function tempDir(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `cc-${name}-`));
}

export function removeDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    // A browser that was killed can hold files a little longer; the OS cleans temp.
  }
}

/** Close the browser, killing it if it doesn't close within a few seconds. */
export async function closeBrowser(browser) {
  if (!browser) return;
  const closed = browser.close().then(() => true, () => false);
  const ok = await Promise.race([closed, wait(5000).then(() => false)]);
  if (!ok) browser.process()?.kill('SIGKILL');
}

/** Stop an http server, dropping the browser's keep-alive connections. */
export function stopServer(server) {
  server.closeAllConnections?.();
  server.close();
}

/** Copy the built extension, pointing every Supabase call at `baseUrl`. */
export function copyExtension(target, baseUrl) {
  fs.cpSync(DIST_CHROME, target, { recursive: true });
  (function rewrite(dir) {
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name);
      if (fs.statSync(file).isDirectory()) rewrite(file);
      else if (name.endsWith('.js')) {
        const text = fs.readFileSync(file, 'utf8');
        if (text.includes(SUPABASE_URL)) fs.writeFileSync(file, text.replaceAll(SUPABASE_URL, baseUrl));
      }
    }
  })(target);
  return target;
}

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Poll until `check` returns something truthy, or fail after `timeout` ms. */
export async function waitFor(check, { timeout = 10000, interval = 200, what = 'condition' } = {}) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    last = await check();
    if (last) return last;
    await wait(interval);
  }
  throw new Error(`Timed out waiting for ${what} (last value: ${JSON.stringify(last)})`);
}
