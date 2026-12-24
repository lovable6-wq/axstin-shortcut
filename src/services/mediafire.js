import * as cheerio from 'cheerio';
import { validateExternalUrl } from '../middleware/security.js';
import { followRedirects } from './aftvResolver.js';
import { inspectPublicPage } from './browserService.js';
import { readText } from '../utils/http.js';

export function isMediaFire(url) { try { return new URL(url).hostname === 'mediafire.com' || new URL(url).hostname.endsWith('.mediafire.com'); } catch { return false; } }
export async function resolveMediaFire(pageUrl) {
  await validateExternalUrl(pageUrl);
  if (new URL(pageUrl).pathname.startsWith('/folder/')) {
    throw Object.assign(new Error('Es una carpeta de MediaFire; usa el enlace de un archivo.'), { status: 422 });
  }
  let browserResult;
  try { browserResult = await inspectPublicPage(pageUrl); } catch { /* static HTML path below */ }
  if (browserResult?.httpStatus >= 400) throw Object.assign(new Error('El archivo de MediaFire no está disponible.'), { status: 404 });
  if (/captcha|verify you are human|sign in to continue/i.test(browserResult?.title || '')) {
    throw Object.assign(new Error('MediaFire requiere CAPTCHA o autenticación; el procesamiento se detuvo.'), { status: 403 });
  }
  let href = browserResult?.downloadUrl;
  let resolvedPage = browserResult?.finalUrl || pageUrl;
  if (!href) {
    const { response, url } = await followRedirects(pageUrl);
    if (!response.ok) throw Object.assign(new Error('El archivo de MediaFire no está disponible.'), { status: 404 });
    const html = await readText(response);
    if (/captcha|verify you are human|sign in to continue/i.test(html)) throw Object.assign(new Error('MediaFire requiere CAPTCHA o autenticación; el procesamiento se detuvo.'), { status: 403 });
    const $ = cheerio.load(html);
    href = $('#downloadButton').attr('href') || $('a[aria-label*="Download"]').attr('href') || $('a#download_link').attr('href');
    resolvedPage = url;
  }
  if (!href) throw Object.assign(new Error('MediaFire no expone un enlace de descarga público disponible.'), { status: 422 });
  const downloadUrl = new URL(href, resolvedPage).toString();
  await validateExternalUrl(downloadUrl);
  return { downloadUrl, pageUrl: resolvedPage, title: browserResult?.title || '' };
}
