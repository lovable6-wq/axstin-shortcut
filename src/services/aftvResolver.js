import * as cheerio from 'cheerio';
import { validateExternalUrl, guardedFetch } from '../middleware/security.js';
import { inspectPublicPage } from './browserService.js';
import { readText } from '../utils/http.js';
const timeout = () => Number(process.env.REQUEST_TIMEOUT_MS || 20000);
export async function followRedirects(rawUrl, { maxRedirects = 8, method = 'GET', allowHttpCodePage = false, anyHost = false } = {}) {
  let current = rawUrl;
  for (let i = 0; i <= maxRedirects; i++) {
    // Some AFTVnews codes are only served over HTTP. Host and IP checks still apply.
    const parsed = new URL(current);
    const httpCodePage = allowHttpCodePage && parsed.protocol === 'http:' && /(^|\.)aftvnews\.com$/.test(parsed.hostname);
    const url = await validateExternalUrl(httpCodePage ? current.replace(/^http:/, 'https:') : current, { anyHost });
    if (httpCodePage) url.protocol = 'http:';
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), timeout());
    let response;
    try { response = await guardedFetch(url, { method, redirect: 'manual', signal: controller.signal, headers: { 'User-Agent': 'AXSTIN-SHORTCUT/1.0', Accept: '*/*' } }, anyHost); }
    catch (e) { throw Object.assign(new Error(e.name === 'AbortError' ? 'El destino tardó demasiado en responder.' : 'No se pudo conectar con el destino.'), { status: 502 }); }
    finally { clearTimeout(timer); }
    if ([301,302,303,307,308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) throw Object.assign(new Error('Redirección sin destino.'), { status: 502 });
      if (i === maxRedirects) throw Object.assign(new Error('Demasiadas redirecciones.'), { status: 502 });
      current = new URL(location, url).toString();
      continue;
    }
    return { response, url: url.toString() };
  }
  throw Object.assign(new Error('No se pudo resolver el destino.'), { status: 502 });
}
export async function resolveAftv(input) {
  try {
    const browser = await inspectPublicPage(input);
    if (browser.httpStatus >= 400) throw Object.assign(new Error(`AFTVnews respondió HTTP ${browser.httpStatus}.`), { status: 404 });
    if (browser.downloadUrl) return { finalUrl: browser.downloadUrl, pageUrl: browser.finalUrl, browser };
    return { finalUrl: browser.redirectUrl || browser.finalUrl, browser };
  } catch (error) {
    if (error.status === 403 || error.status === 404) throw error;
    // Network-only resolution remains a safe fallback when browser runtime is unavailable.
    const result = await followRedirects(input, { allowHttpCodePage: true, anyHost: true });
    let finalUrl = result.url;
    if (/(^|\.)aftvnews\.com$/.test(new URL(finalUrl).hostname)) {
      const href = cheerio.load(await readText(result.response))('#redirect_message a').attr('href');
      // Downloads themselves are always fetched over HTTPS.
      if (href) finalUrl = new URL(href, finalUrl).toString().replace(/^http:/, 'https:');
    }
    if (!result.response.bodyUsed) await result.response.body?.cancel();
    return { ...result, finalUrl, browserFallback: true };
  }
}
