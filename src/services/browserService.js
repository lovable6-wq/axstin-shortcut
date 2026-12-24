import { chromium } from 'playwright';
import { validateExternalUrl } from '../middleware/security.js';

let browserPromise;
let browserState = 'stopped';
let active = 0;
const maxConcurrent = Math.max(1, Number(process.env.BROWSER_CONCURRENCY || 1));
const queue = [];
const maxQueue = Math.max(1, Number(process.env.BROWSER_QUEUE_MAX || 10));
const timeoutMs = Math.max(5000, Number(process.env.BROWSER_TIMEOUT_MS || 18000));

async function acquire() {
  if (active < maxConcurrent) { active++; return; }
  await new Promise((resolve, reject) => {
    const item = { resolve: () => { clearTimeout(timer); active++; resolve(); } };
    const timer = setTimeout(() => {
      const index = queue.indexOf(item);
      if (index >= 0) queue.splice(index, 1);
      reject(Object.assign(new Error('El navegador está ocupado; intenta de nuevo.'), { status: 503 }));
    }, timeoutMs);
    queue.push(item);
  });
}
function release() {
  active = Math.max(0, active - 1);
  queue.shift()?.resolve();
}
async function launch() {
  browserState = 'starting';
  const executablePath = process.env.CHROMIUM_PATH || undefined;
  const instance = await chromium.launch({
    headless: true,
    executablePath,
    args: [
      '--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage',
      '--disable-gpu', '--disable-background-networking', '--disable-extensions',
      '--disable-sync', '--disable-default-apps', '--no-first-run',
      '--no-zygote', '--disable-features=Translate,BackForwardCache'
    ],
    timeout: timeoutMs
  });
  instance.on('disconnected', () => { browserState = 'disconnected'; browserPromise = undefined; });
  browserState = 'ready';
  return instance;
}
async function getBrowser() {
  if (!browserPromise) browserPromise = launch().catch(error => {
    browserState = 'unavailable';
    browserPromise = undefined;
    throw Object.assign(new Error('El navegador Chromium no está disponible.'), { status: 503, cause: error });
  });
  return browserPromise;
}
export async function startBrowser() {
  try { await getBrowser(); return true; }
  catch (error) { console.error('[browser] startup failed:', error.message); return false; }
}
export function browserHealth() {
  return { state: browserState, activePages: active, queued: queue.length, maxConcurrent };
}
export async function closeBrowser() {
  const instance = await browserPromise?.catch(() => undefined);
  browserPromise = undefined;
  if (instance) await instance.close().catch(() => {});
  browserState = 'stopped';
}
export async function inspectPublicPage(rawUrl) {
  await acquire();
  let context, killer;
  try {
    const url = await validateExternalUrl(rawUrl);
    const instance = await getBrowser();
    context = await instance.newContext({
      acceptDownloads: false,
      javaScriptEnabled: true,
      serviceWorkers: 'block',
      ignoreHTTPSErrors: false,
      locale: 'es-MX',
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    });
    // page.evaluate has no timeout of its own: a page stuck in a loop would hold the only slot forever.
    killer = setTimeout(() => context.close().catch(() => {}), timeoutMs * 2);
    const page = await context.newPage();
    page.setDefaultNavigationTimeout(timeoutMs);
    page.setDefaultTimeout(Math.min(timeoutMs, 5000));

    // Every browser request is checked independently. No arbitrary local/private navigation.
    await page.route('**/*', async route => {
      const requestUrl = route.request().url();
      if (!/^https?:\/\//i.test(requestUrl)) return route.abort();
      try {
        await validateExternalUrl(requestUrl);
        return route.continue();
      } catch {
        return route.abort('blockedbyclient');
      }
    });

    const response = await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout: timeoutMs });
    await page.waitForTimeout(900);
    const result = await page.evaluate(() => {
      const anchors = [...document.querySelectorAll('a[href]')].map(a => ({
        href: a.href, text: (a.innerText || a.getAttribute('aria-label') || '').trim()
      }));
      const download = document.querySelector('#downloadButton, a#download_link, a[download]');
      const metaRefresh = document.querySelector('meta[http-equiv="refresh" i]')?.content || '';
      // AFTVnews codes show the target and only navigate to it after a 6s countdown.
      const redirect = /(^|\.)aftvnews\.com$/.test(location.hostname)
        ? document.querySelector('#redirect_message a[href]') : null;
      return {
        redirectUrl: redirect?.href || '',
        title: document.title || '',
        finalUrl: location.href,
        downloadUrl: download?.href || '',
        anchors: anchors.slice(0, 80),
        metaRefresh
      };
    });
    return { ...result, httpStatus: response?.status() || 0 };
  } catch (error) {
    if (error.status) throw error;
    throw Object.assign(new Error('No se pudo inspeccionar la página con Chromium.'), { status: 502, cause: error });
  } finally {
    clearTimeout(killer);
    await context?.close().catch(() => {});
    release();
  }
}
