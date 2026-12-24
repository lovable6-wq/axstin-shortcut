import { resolveAftv, followRedirects } from './aftvResolver.js';
import { isMediaFire, resolveMediaFire } from './mediafire.js';
import { looksLikeFile, inspectFile } from './fileDetector.js';
import { saveFile, setApkInfo, storageRoot } from '../storage/fileStorage.js';
import { readApkInfo } from './apkInfo.js';
import path from 'node:path';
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

async function runProcessInput(parsed, update, ownerToken) {
  update('Resolviendo enlace');
  let target = parsed.url;
  if (parsed.kind === 'aftv') {
    const resolved = await resolveAftv(parsed.url);
    target = resolved.finalUrl;
  }
  update('Analizando destino');
  if (isMediaFire(target)) {
    const mf = await resolveMediaFire(target);
    target = mf.downloadUrl;
  }
  // A code is a public short link, so its target is not limited to the allowlist.
  const anyHost = parsed.kind === 'aftv';
  let { response, url } = await followRedirects(target, { anyHost });
  // Short links only reveal they point to a MediaFire page after redirecting.
  if (response.ok && isMediaFire(url) && response.headers.get('content-type')?.includes('text/html')) {
    await response.body?.cancel();
    ({ response, url } = await followRedirects((await resolveMediaFire(url)).downloadUrl, { anyHost }));
  }
  if (!response.ok) throw Object.assign(new Error(`El destino respondió HTTP ${response.status}.`), { status: 502 });
  update('Detectando archivo');
  if (!looksLikeFile(response.headers, url)) throw Object.assign(new Error('No se detectó un archivo descargable.'), { status: 422 });
  const declaredLength = Number(response.headers.get('content-length') || 0);
  if (declaredLength > maxBytes()) throw Object.assign(new Error('El archivo supera el tamaño máximo permitido.'), { status: 413 });
  update('Descargando archivo');
  const reader = response.body?.getReader();
  if (!reader) throw Object.assign(new Error('El servidor no entregó contenido descargable.'), { status: 422 });
  const chunks = []; let total = 0; let bodyTimedOut = false;
  const expire = () => { bodyTimedOut = true; reader.cancel('download timeout').catch(() => {}); };
  // Large files take longer than one request timeout: give up on a stall, or past the overall cap.
  const stallMs = Number(process.env.REQUEST_TIMEOUT_MS || 20000);
  let stallTimer = setTimeout(expire, stallMs);
  const totalTimer = setTimeout(expire, Number(process.env.DOWNLOAD_TIMEOUT_MS || 300000));
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      clearTimeout(stallTimer); stallTimer = setTimeout(expire, stallMs);
      total += value.length;
      if (total > maxBytes()) {
        await reader.cancel();
        throw Object.assign(new Error('El archivo supera el tamaño máximo permitido.'), { status: 413 });
      }
      chunks.push(Buffer.from(value));
      update('Descargando archivo', { received: total, total: declaredLength });
    }
  } finally { clearTimeout(stallTimer); clearTimeout(totalTimer); }
  if (bodyTimedOut) throw Object.assign(new Error('La descarga superó el tiempo máximo permitido.'), { status: 504 });
  if (total === 0) throw Object.assign(new Error('El archivo está vacío.'), { status: 422 });
  const buffer = Buffer.concat(chunks);
  const meta = await inspectFile(buffer, response.headers, url);
  const id = newId();
  const record = await saveFile({
    id, ownerToken, file: buffer, meta,
    source: parsed.kind === 'aftv' ? 'AFTVnews' : new URL(parsed.url).hostname
  });
  if (record.extension === 'APK') {
    update('Leyendo la app');
    await setApkInfo(record, await readApkInfo(path.join(storageRoot(), record.diskName)));
  }
  return { record, ownerToken };
}

export async function processInput(parsed, update, ownerToken) {
  await acquireJob(update);
  try { return await runProcessInput(parsed, update, ownerToken); }
  finally { releaseJob(); }
}
