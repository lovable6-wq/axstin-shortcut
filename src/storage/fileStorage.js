import fs from 'node:fs/promises';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import { tokenHash } from '../utils/identifiers.js';
const root = path.resolve(process.env.STORAGE_PATH || './data/downloads');
const manifest = path.join(root, 'metadata.json');
let records = new Map();
export async function initStorage() {
  await fs.mkdir(root, { recursive: true });
  try {
    const data = JSON.parse(await fs.readFile(manifest, 'utf8'));
    records = new Map(data.map(item => [item.id, item]));
  } catch { records = new Map(); }
  // Metadata pointing to missing files is discarded on recovery.
  for (const [id, item] of records) {
    try { await fs.access(path.join(root, item.diskName)); }
    catch { records.delete(id); }
  }
  // Files a crash left behind would fill the disk: drop anything no record points to.
  const known = new Set([...records.values()].map(item => item.diskName));
  for (const name of await fs.readdir(root))
    if (/\.(blob|part)$/.test(name) && !known.has(name)) await fs.rm(path.join(root, name), { force: true });
  await persist();
}
// Writes share one temp file, so they run one after another.
let pending = Promise.resolve();
function persist() {
  const next = pending.then(writeManifest);
  pending = next.catch(() => {});
  return next;
}
async function writeManifest() {
  const temp = `${manifest}.tmp`;
  await fs.writeFile(temp, JSON.stringify([...records.values()]), { mode: 0o600 });
  await fs.rename(temp, manifest);
}
export async function setApkInfo(record, apk) { record.apk = apk; await persist(); }
export function getRecord(id) { return records.get(id); }
export function getByShort(code) { return allRecords().find(r => r.short === code); }
// Three letters, typed with a TV remote; i, l and o are left out because they read like 1 and 0.
const LETTERS = 'abcdefghjkmnpqrstuvwxyz';
function newShort() {
  let code;
  do { code = Array.from({ length: 3 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); } while (code === 'api' || getByShort(code));
  return code;
}
export function allRecords() { return [...records.values()]; }
// Bytes being saved right now, so two jobs cannot both take the last free space.
let reserved = 0;
// `file` is the content, or `tempPath` a finished download to move into place.
export async function saveFile({ id, ownerToken, file, tempPath, meta, source }) {
  const max = Number(process.env.MAX_STORAGE_SIZE_MB || 2048) * 1024 * 1024;
  const bytes = file ? file.length : meta.size;
  if (allRecords().reduce((n, r) => n + r.size, 0) + reserved + bytes > max) throw Object.assign(new Error('El almacenamiento temporal está lleno.'), { status: 507 });
  const diskName = `${id}.blob`, target = path.join(root, diskName);
  reserved += bytes;
  try {
    if (file) await fs.writeFile(target, file, { flag: 'wx', mode: 0o600 });
    else await fs.rename(tempPath, target);
    const now = Date.now(), ttl = Number(process.env.FILE_TTL_SECONDS || 720) * 1000;
    const record = { id, short: newShort(), diskName, name: meta.name, mime: meta.mime, extension: meta.extension, size: meta.size,
      createdAt: now, expiresAt: now + ttl, state: 'available', source, ownerHash: tokenHash(ownerToken) };
    records.set(id, record);
    try { await persist(); } catch (e) { records.delete(id); await fs.unlink(target).catch(()=>{}); throw e; }
    return record;
  } finally { reserved -= bytes; }
}
export async function deleteRecord(id) {
  const record = records.get(id);
  if (!record) return false;
  records.delete(id); await persist();
  await fs.unlink(path.join(root, record.diskName)).catch(e => { if (e.code !== 'ENOENT') throw e; });
  return true;
}
export async function readFile(record) { return fs.readFile(path.join(root, record.diskName)); }
export async function cleanupExpired() {
  const now = Date.now(); let count = 0;
  for (const [id, record] of records) if (record.expiresAt <= now) { await deleteRecord(id); count++; }
  return count;
}
export function storageRoot() { return root; }
