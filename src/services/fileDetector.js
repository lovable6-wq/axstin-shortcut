import path from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import mime from 'mime-types';
import { safeFilename } from '../utils/validation.js';

const MAX = () => Number(process.env.MAX_FILE_SIZE_MB || 250) * 1024 * 1024;
export function looksLikeFile(headers, url) {
  const type = (headers.get('content-type') || '').split(';')[0].toLowerCase();
  const disposition = headers.get('content-disposition') || '';
  const ext = path.extname(new URL(url).pathname);
  return !!(disposition.toLowerCase().includes('attachment') || (type && !type.includes('text/html') && !type.includes('application/json')) || ext);
}
export async function inspectFile(buffer, headers, url) {
  if (buffer.length > MAX()) throw Object.assign(new Error('El archivo supera el tamaño máximo permitido.'), { status: 413 });
  const declared = (headers.get('content-type') || 'application/octet-stream').split(';')[0].toLowerCase();
  if (declared.includes('text/html') || buffer.subarray(0, 1000).toString('utf8').trimStart().toLowerCase().startsWith('<!doctype html')) {
    throw Object.assign(new Error('El destino devolvió una página web, no un archivo descargable.'), { status: 422 });
  }
  const disposition = headers.get('content-disposition') || '';
  const utf = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  const plain = disposition.match(/filename="?([^";]+)"?/i);
  // fetch() reads header bytes as latin1; servers usually send UTF-8.
  const utf8 = plain && Buffer.from(plain[1], 'latin1').toString('utf8');
  let name = utf ? decodeURIComponent(utf[1]) : utf8?.includes('\uFFFD') ? plain[1] : utf8;
  if (!name) name = path.basename(new URL(url).pathname) || 'download';
  name = safeFilename(name);
  const detected = await fileTypeFromBuffer(buffer.subarray(0, 4100)).catch(() => undefined);
  const ext = path.extname(name).toLowerCase().replace(/^\.jpeg$/, '.jpg');
  // An APK is a ZIP container, so content sniffing may report it as zip or jar.
  const isApk = ext === '.apk' && ['zip', 'jar', 'apk'].includes(detected?.ext);
  if (detected && ext && detected.ext && ext !== `.${detected.ext}` && !isApk) {
    throw Object.assign(new Error('La extensión del archivo no coincide con su contenido.'), { status: 422 });
  }
  const mimeType = isApk ? 'application/vnd.android.package-archive' : detected?.mime || (declared !== 'application/octet-stream' ? declared : mime.lookup(name) || 'application/octet-stream');
  return { name, mime: mimeType, extension: path.extname(name).slice(1).toUpperCase() || 'BIN', size: buffer.length };
}
