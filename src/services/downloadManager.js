import { resolveAftv, followRedirects } from './aftvResolver.js';
import { isMediaFire, resolveMediaFire } from './mediafire.js';
import { looksLikeFile, inspectFile } from './fileDetector.js';
import { saveFile, setApkInfo, storageRoot } from '../storage/fileStorage.js';
import { readApkInfo } from './apkInfo.js';
import path from 'node:path';
import fs from 'node:fs/promises';
import { newId } from '../utils/identifiers.js';

const maxBytes = () => Number(process.env.MAX_FILE_SIZE_MB || 250) * 1024 * 1024;
const maxJobs = Math.max(1, Number(process.env.MAX_ACTIVE_JOBS || 1));
const maxQueue = Math.max(1, Number(process.env.MAX_JOB_QUEUE || 8));
const waitingJobs = [];
let activeJobs = 0;

export function queuePosition(key) { return waitingJobs.findIndex(item => item.key === key) + 1; }

async function acquireJob(key) {
  if (activeJobs < maxJobs) { activeJobs++; return; }
  if (waitingJobs.length >= maxQueue) {
    throw Object.assign(new Error('El servicio está ocupado. Intenta de nuevo en unos momentos.'), { status: 503 });
  }
  await new Promise((resolve, reject) => {
    const item = { key, resolve: () => { clearTimeout(timer); activeJobs++; resolve(); } };
    const timer = setTimeout(() => {
      const index = waitingJobs.indexOf(item);
      if (index >= 0) waitingJobs.splice(index, 1);
      reject(Object.assign(new Error('La solicitud esperó demasiado en la cola.'), { status: 503 }));
    }, Number(process.env.JOB_QUEUE_TIMEOUT_MS || 300000));
    waitingJobs.push(item);
    key('En cola');
  });
}
function releaseJob() {
  activeJobs = Math.max(0, activeJobs - 1);
  waitingJobs.shift()?.resolve();
}

const fail = (message, status, transient) => Object.assign(new Error(message), { status, transient });
const retries = () => Number(process.env.DOWNLOAD_RETRIES ?? 2);
const retryDelay = () => Number(process.env.RETRY_DELAY_MS ?? 1500);

// Streams the body to disk so a large file never sits in memory. Returns its size and first bytes.
async function writeBody(response, target, declaredLength, update) {
  const reader = response.body?.getReader();
  if (!reader) throw fail('El servidor no entregó contenido descargable.', 422);
  const handle = await fs.open(target, 'w', 0o600);
  const head = []; let headBytes = 0, total = 0, timedOut = false;
  const expire = () => { timedOut = true; reader.cancel('download timeout').catch(() => {}); };
  // Large files take longer than one request timeout: give up on a stall, or past the overall cap.
  const stallMs = Number(process.env.REQUEST_TIMEOUT_MS || 20000);
  let stallTimer = setTimeout(expire, stallMs);
  const totalTimer = setTimeout(expire, Number(process.env.DOWNLOAD_TIMEOUT_MS || 300000));
  try {
    while (true) {
      const { done, value } = await reader.read().catch(() => { throw fail('Se cortó la descarga desde el origen.', 502, true); });
      if (done) break;
      clearTimeout(stallTimer); stallTimer = setTimeout(expire, stallMs);
      total += value.length;
      if (total > maxBytes()) throw fail('El archivo supera el tamaño máximo permitido.', 413);
      if (headBytes < 4100) { head.push(Buffer.from(value.subarray(0, 4100 - headBytes))); headBytes += head.at(-1).length; }
      await handle.writeFile(value);
      update('Descargando archivo', { received: total, total: declaredLength });
    }
  } finally {
    clearTimeout(stallTimer); clearTimeout(totalTimer);
    reader.cancel().catch(() => {});
    await handle.close();
  }
  if (timedOut) throw fail('La descarga superó el tiempo máximo permitido.', 504, true);
  if (total === 0) throw fail('El archivo está vacío.', 422, true);
  return { size: total, head: Buffer.concat(head) };
}

async function fetchFile(parsed, update, ownerToken) {
  update('Resolviendo enlace');
  let target = parsed.url;
  if (parsed.kind === 'aftv') target = (await resolveAftv(parsed.url)).finalUrl;
  update('Analizando destino');
  if (isMediaFire(target)) target = (await resolveMediaFire(target)).downloadUrl;
  // A code is a public short link, so its target is not limited to the allowlist.
  const anyHost = parsed.kind === 'aftv';
  let { response, url } = await followRedirects(target, { anyHost });
  const id = newId();
  const temp = path.join(storageRoot(), `${id}.part`);
  try {
    // Short links only reveal they point to a MediaFire page after redirecting.
    if (response.ok && isMediaFire(url) && response.headers.get('content-type')?.includes('text/html')) {
      await response.body?.cancel();
      ({ response, url } = await followRedirects((await resolveMediaFire(url)).downloadUrl, { anyHost }));
    }
    if (!response.ok) throw fail(`El destino respondió HTTP ${response.status}.`, 502, response.status === 429 || response.status >= 500);
    update('Detectando archivo');
    if (!looksLikeFile(response.headers, url)) throw fail('No se detectó un archivo descargable.', 422);
    const declaredLength = Number(response.headers.get('content-length') || 0);
    if (declaredLength > maxBytes()) throw fail('El archivo supera el tamaño máximo permitido.', 413);
    update('Descargando archivo');
    const { size, head } = await writeBody(response, temp, declaredLength, update);
    const meta = await inspectFile(head, response.headers, url, size);
    return await saveFile({
      id, ownerToken, tempPath: temp, meta,
      source: parsed.kind === 'aftv' ? 'AFTVnews' : new URL(parsed.url).hostname
    });
  } finally {
    // After a successful save the temporary file has already been moved.
    await fs.rm(temp, { force: true });
    if (response.body && !response.body.locked) response.body.cancel().catch(() => {});
  }
}

async function runProcessInput(parsed, update, ownerToken) {
  let record;
  // A source that hiccups usually works on the next try.
  for (let attempt = 0; !record; attempt++) {
    try { record = await fetchFile(parsed, update, ownerToken); }
    catch (error) {
      // Plain 502/504 are connection failures; `transient: false` marks answers that will not change.
      const transient = error.transient ?? [502, 504].includes(error.status);
      if (!transient || attempt >= retries()) throw error;
      update('Reintentando');
      await new Promise(resolve => setTimeout(resolve, retryDelay() * (attempt + 1)));
    }
  }
  if (record.extension === 'APK') {
    update('Leyendo la app');
    // The card is extra: the file is already saved and must be delivered even if this fails.
    await setApkInfo(record, await readApkInfo(path.join(storageRoot(), record.diskName)))
      .catch(error => console.warn('[apk] could not save info:', error.message));
  }
  return { record, ownerToken };
}

export async function processInput(parsed, update, ownerToken) {
  await acquireJob(update);
  try { return await runProcessInput(parsed, update, ownerToken); }
  finally { releaseJob(); }
}
